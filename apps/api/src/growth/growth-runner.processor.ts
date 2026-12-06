import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Job, Queue } from 'bullmq';
import { DataSource, Repository } from 'typeorm';
import { CampaignsService } from '../command-center/campaigns.service';
import { SegmentationService } from '../command-center/segmentation.service';
import { Contact } from './contact.entity';
import { GrowthBus } from './growth-bus';
import { GrowthGateService } from './growth-gate.service';
import { Journey } from './journey.entity';
import { JourneysService } from './journeys.service';

export const GROWTH_RUNNER_QUEUE = 'growth-runner';

/** Segments whose new members fire segment.joined (filter: { segment: key }). */
const WATCHED_SEGMENTS = ['all_active', 'plan_basic', 'plan_pro', 'plan_business', 'read_only', 'no_bank_connected', 'payment_failed'];

/** Registers the repeat jobs once per boot (BullMQ dedupes by repeat key). */
@Injectable()
export class GrowthRunnerScheduler implements OnModuleInit {
  private readonly logger = new Logger(GrowthRunnerScheduler.name);
  constructor(@InjectQueue(GROWTH_RUNNER_QUEUE) private readonly queue: Queue) {}

  /** Not awaited: a slow Redis must never hold up the API booting. */
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    void (async () => {
      await this.queue.add('tick', {}, { repeat: { pattern: '* * * * *' }, jobId: 'growth-tick', removeOnComplete: 50, removeOnFail: 50 });
      // 10:00 UTC = 5 or 6 a.m. Toronto, before the sending window opens.
      await this.queue.add('daily', {}, { repeat: { pattern: '0 10 * * *' }, jobId: 'growth-daily', removeOnComplete: 20, removeOnFail: 20 });
      this.logger.log('Growth runner scheduled (every minute + daily 10:00 UTC)');
    })().catch((err) => this.logger.error(`Could not schedule growth runner: ${(err as Error).message}`));
  }
}

/**
 * Phase 40.9 B — the clock behind hands-off campaigns.
 * tick (every minute): journey steps that are due, scheduled and recurring
 * campaigns, subject A/B decisions.
 * daily: no bank after N days, segment joins, yearly date triggers,
 * leads with no activity marked lost.
 */
@Processor(GROWTH_RUNNER_QUEUE)
export class GrowthRunnerProcessor extends WorkerHost {
  private readonly logger = new Logger(GrowthRunnerProcessor.name);

  constructor(
    @InjectRepository(Contact) private readonly contactRepo: Repository<Contact>,
    @InjectRepository(Journey) private readonly journeyRepo: Repository<Journey>,
    private readonly dataSource: DataSource,
    private readonly journeys: JourneysService,
    private readonly campaigns: CampaignsService,
    private readonly segments: SegmentationService,
    private readonly gate: GrowthGateService,
    private readonly bus: GrowthBus,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (job.name === 'tick') return this.tick();
    if (job.name === 'daily') return this.daily();
  }

  async tick(): Promise<void> {
    await this.journeys.runDue().catch((e) => this.logger.error(`journeys: ${(e as Error).message}`));
    await this.campaigns.runDue().catch((e) => this.logger.error(`campaigns: ${(e as Error).message}`));
    if (new Date().getUTCMinutes() % 15 === 0) {
      await this.journeys.decideStepWinners().catch((e) => this.logger.error(`ab: ${(e as Error).message}`));
    }
  }

  async daily(): Promise<void> {
    const s = await this.gate.settings();
    const jobs: [string, () => Promise<number>][] = [
      ['bank.not_connected', () => this.noBank(s.bank_reminder_days)],
      ['segment.joined', () => this.segmentJoins()],
      ['date', () => this.dateTriggers()],
      ['leads lost', () => this.leadsLost(s.lead_lost_days)],
    ];
    for (const [name, fn] of jobs) {
      try { const n = await fn(); if (n) this.logger.log(`daily ${name}: ${n}`); } catch (e) { this.logger.error(`daily ${name}: ${(e as Error).message}`); }
    }
  }

  /** Businesses created N days ago (one-day window) that still have no bank. */
  async noBank(days: number): Promise<number> {
    const rows: { email: string; business_id: string; name: string }[] = await this.dataSource.query(
      `SELECT DISTINCT ON (s.business_id) s.customer_email AS email, s.business_id, b.name
         FROM subscriptions s JOIN businesses b ON b.id = s.business_id
        WHERE s.customer_email IS NOT NULL AND b.deleted_at IS NULL
          AND b.created_at <  now() - make_interval(days => $1)
          AND b.created_at >= now() - make_interval(days => $1 + 1)
          AND NOT EXISTS (SELECT 1 FROM plaid_items p WHERE p.business_id = s.business_id AND p.is_deleted = false)`,
      [days],
    );
    rows.forEach((r) => this.bus.emit('bank.not_connected', { email: r.email, business_id: r.business_id, business_name: r.name, days }));
    return rows.length;
  }

  /**
   * Fire segment.joined for people who entered a watched segment since
   * yesterday. Membership is kept on the contact (attributes.segments);
   * the first run only records a baseline, so nobody gets a burst.
   */
  async segmentJoins(): Promise<number> {
    const baseline = !(await this.dataSource.query(`SELECT 1 FROM growth_events WHERE type = 'segments.baseline' LIMIT 1`)).length;
    const members = new Map<string, Set<string>>();
    const businessOf = new Map<string, string>();
    for (const key of WATCHED_SEGMENTS) {
      for (const r of await this.segments.resolve(key)) {
        const e = r.email.toLowerCase().trim();
        if (!members.has(e)) members.set(e, new Set());
        members.get(e)!.add(key);
        if (r.businessId) businessOf.set(e, r.businessId);
      }
    }
    let fired = 0;
    const contacts = await this.contactRepo.find({ where: {}, select: ['id', 'email', 'attributes'] });
    const byEmail = new Map(contacts.map((c) => [c.email, c]));
    for (const [email, now] of members) {
      const c = byEmail.get(email);
      const before = new Set<string>((c?.attributes?.segments as string[]) ?? []);
      if (!baseline) {
        for (const key of now) {
          if (!before.has(key)) { this.bus.emit('segment.joined', { email, segment: key, business_id: businessOf.get(email) ?? null }); fired++; }
        }
      }
      if (c && (before.size !== now.size || [...now].some((k) => !before.has(k)))) {
        await this.contactRepo.update(c.id, { attributes: { ...(c.attributes ?? {}), segments: [...now] } });
      }
    }
    // People who left every watched segment.
    for (const c of contacts) {
      if (!members.has(c.email) && (c.attributes?.segments as string[] | undefined)?.length) {
        await this.contactRepo.update(c.id, { attributes: { ...(c.attributes ?? {}), segments: [] } });
      }
    }
    if (baseline) await this.dataSource.query(`INSERT INTO growth_events (type, payload) VALUES ('segments.baseline', '{}')`);
    return fired;
  }

  /** Yearly date journeys: filter { month, day, kind? } (kind defaults to customer). */
  async dateTriggers(): Promise<number> {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', month: 'numeric', day: 'numeric' }).formatToParts(now);
    const month = Number(parts.find((p) => p.type === 'month')?.value);
    const day = Number(parts.find((p) => p.type === 'day')?.value);
    const journeys = await this.journeyRepo.find({ where: { trigger_event: 'date', is_active: true } });
    let n = 0;
    for (const j of journeys) {
      const f = j.trigger_filter ?? {};
      if (Number(f.month) !== month || Number(f.day) !== day) continue;
      const kind = (f.kind as string) || 'customer';
      const people = await this.contactRepo.find({ where: { kind: kind as Contact['kind'] } });
      for (const c of people) if (await this.journeys.enroll(j, c, { email: c.email, business_id: c.business_id })) n++;
    }
    return n;
  }

  /** Leads with no change in N days that never converted. */
  async leadsLost(days: number): Promise<number> {
    const res: unknown[] = await this.dataSource.query(
      `UPDATE leads SET status = 'lost', updated_at = now()
        WHERE status IN ('new', 'contacted', 'nurturing') AND deleted_at IS NULL
          AND updated_at < now() - make_interval(days => $1)
        RETURNING id`,
      [days],
    );
    return Array.isArray(res[0]) ? (res[0] as unknown[]).length : res.length;
  }
}
