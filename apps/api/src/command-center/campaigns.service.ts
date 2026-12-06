import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { DataSource, In, LessThanOrEqual, Repository } from 'typeorm';
import { Queue } from 'bullmq';
import { Campaign } from './campaign.entity';
import { CampaignRecipient } from './campaign-recipient.entity';
import { SegmentationService, type SegmentRecipient } from './segmentation.service';
import { EmailTemplatesService } from './email-templates.service';
import { CampaignEmailJobData } from './campaign-email.processor';
import { GrowthGateService } from '../growth/growth-gate.service';

export type Recurrence = 'none' | 'weekly' | 'monthly';

export interface CreateCampaignDto {
  name: string;
  template_id: string;
  segment_key: string;
  scheduled_at?: string;
  created_by?: string;
  template_variables?: Record<string, string>;
  recipient_variables?: Record<string, Record<string, string>>;
  recipient_filter?: string[];
  /** Phase 40.9 */
  recurrence?: Recurrence;
  subject_b?: string | null;
  ab_test_pct?: number;
  ab_decide_hours?: number;
}

/** Next run for a recurring campaign (same weekday/time next week, same day next month). */
export function nextRun(from: Date, recurrence: Recurrence): Date | null {
  if (recurrence === 'weekly') return new Date(from.getTime() + 7 * 86_400_000);
  if (recurrence === 'monthly') {
    const d = new Date(from);
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d;
  }
  return null;
}

/** Deterministic split: the first pct% of a shuffled list are the test group, alternating A/B. */
export function splitForTest<T>(list: T[], pct: number): { a: T[]; b: T[]; rest: T[] } {
  const shuffled = [...list].sort(() => Math.random() - 0.5);
  const testSize = Math.min(shuffled.length, Math.max(2, Math.round((shuffled.length * pct) / 100)));
  const test = shuffled.slice(0, testSize);
  return { a: test.filter((_, i) => i % 2 === 0), b: test.filter((_, i) => i % 2 === 1), rest: shuffled.slice(testSize) };
}

/**
 * Campaigns (one-off, scheduled or recurring). Phase 40.9: the audience is
 * worked out at send time, nobody gets the same campaign twice, large sends
 * need a typed confirmation, and an optional subject A/B test picks a winner
 * by open rate before the rest of the audience gets it.
 */
@Injectable()
export class CampaignsService {
  private readonly logger = new Logger(CampaignsService.name);

  constructor(
    @InjectRepository(Campaign) private readonly campaignRepo: Repository<Campaign>,
    @InjectRepository(CampaignRecipient) private readonly recipientRepo: Repository<CampaignRecipient>,
    @InjectQueue('campaign-email') private readonly campaignQueue: Queue,
    private readonly segmentationService: SegmentationService,
    private readonly templatesService: EmailTemplatesService,
    private readonly gate: GrowthGateService,
    private readonly dataSource: DataSource,
  ) {}

  findAll(): Promise<Campaign[]> {
    return this.campaignRepo.find({ relations: ['template'], order: { created_at: 'DESC' } });
  }

  private async get(id: string): Promise<Campaign> {
    const c = await this.campaignRepo.findOne({ where: { id } });
    if (!c) throw new NotFoundException('Campaign not found');
    return c;
  }

  async create(dto: CreateCampaignDto): Promise<Campaign> {
    await this.templatesService.findSendable(dto.template_id);
    const recurrence: Recurrence = dto.recurrence && ['weekly', 'monthly'].includes(dto.recurrence) ? dto.recurrence : 'none';
    const subjectB = dto.subject_b?.trim() || null;
    if (subjectB && recurrence === 'none' && dto.recipient_filter?.length && dto.recipient_filter.length < 20) {
      throw new BadRequestException('A subject test needs at least 20 recipients.');
    }
    const campaign = this.campaignRepo.create({
      name: dto.name.trim(),
      template_id: dto.template_id,
      segment_key: dto.segment_key,
      status: 'draft',
      created_by: dto.created_by ?? null,
      scheduled_at: dto.scheduled_at ? new Date(dto.scheduled_at) : null,
      template_variables: dto.template_variables ?? null,
      recipient_variables: dto.recipient_variables ?? null,
      recipient_filter: dto.recipient_filter ?? null,
      recurrence,
      subject_b: subjectB,
      ab_test_pct: Math.min(50, Math.max(10, dto.ab_test_pct ?? 20)),
      ab_decide_hours: Math.min(48, Math.max(1, dto.ab_decide_hours ?? 4)),
    });
    return this.campaignRepo.save(campaign);
  }

  /** Who would get this campaign right now (segment + allowlist − already sent). */
  async audience(c: Campaign): Promise<SegmentRecipient[]> {
    let list = await this.segmentationService.resolve(c.segment_key);
    if (c.recipient_filter?.length) {
      const allow = new Set(c.recipient_filter.map((e) => e.toLowerCase()));
      list = list.filter((r) => allow.has(r.email.toLowerCase()));
    }
    const seen = new Set<string>();
    list = list.filter((r) => {
      const e = r.email.toLowerCase().trim();
      if (!e || seen.has(e)) return false;
      seen.add(e);
      return true;
    });
    if (!list.length) return list;
    const already: { email: string }[] = await this.dataSource.query(
      `SELECT DISTINCT lower(email) AS email FROM campaign_recipients WHERE campaign_id = $1`, [c.id],
    );
    const sent = new Set(already.map((r) => r.email));
    return list.filter((r) => !sent.has(r.email.toLowerCase()));
  }

  /** Recipient count + whether a typed confirmation is needed (for the wizard). */
  async preflight(id: string) {
    const c = await this.get(id);
    const list = await this.audience(c);
    const s = await this.gate.settings();
    return { count: list.length, needs_confirmation: list.length >= s.large_send_threshold, threshold: s.large_send_threshold };
  }

  /**
   * Send now, or schedule (and repeat). Sends at or above the large-send
   * threshold need `confirm` to equal the recipient count, typed by the admin.
   */
  async send(id: string, confirm?: string | number): Promise<Campaign> {
    const c = await this.get(id);
    if (!['draft', 'paused'].includes(c.status)) throw new BadRequestException(`Cannot send a campaign with status: ${c.status}`);
    const list = await this.audience(c);
    if (!list.length) throw new BadRequestException('No one to send to: the audience is empty (or everyone already got it).');
    const s = await this.gate.settings();
    if (list.length >= s.large_send_threshold && String(confirm ?? '').trim() !== String(list.length)) {
      throw new BadRequestException(`This goes to ${list.length} people. Type ${list.length} to confirm.`);
    }
    const now = Date.now();
    const at = c.scheduled_at && c.scheduled_at.getTime() > now ? c.scheduled_at : null;
    if (at || c.recurrence !== 'none') {
      c.status = c.recurrence !== 'none' ? 'active' : 'scheduled';
      c.next_run_at = at ?? new Date();
      await this.campaignRepo.save(c);
      if (!at) await this.dispatch(c);
      return c;
    }
    await this.dispatch(c, list);
    return c;
  }

  /** Queue one run: audience computed now; A/B test on the first run when a subject B is set. */
  async dispatch(c: Campaign, precomputed?: SegmentRecipient[]): Promise<number> {
    const list = precomputed ?? (await this.audience(c));
    const run = c.run_count + 1;
    c.run_count = run;
    c.last_run_at = new Date();
    c.next_run_at = nextRun(c.next_run_at ?? new Date(), c.recurrence as Recurrence);
    if (!list.length) {
      if (c.recurrence === 'none') c.status = c.status === 'testing' ? c.status : 'sent';
      await this.campaignRepo.save(c);
      return 0;
    }

    const abTest = !!c.subject_b && !c.ab_winner && run === 1 && list.length >= 20;
    if (abTest) {
      const { a, b, rest } = splitForTest(list, c.ab_test_pct);
      await this.queue(c, a, 'a', run, 'pending');
      await this.queue(c, b, 'b', run, 'pending');
      await this.queue(c, rest, null, run, 'held');
      c.status = 'testing';
      c.ab_decide_at = new Date(Date.now() + c.ab_decide_hours * 3_600_000);
    } else {
      const variant = c.subject_b ? ((c.ab_winner as 'a' | 'b' | null) ?? 'a') : null;
      await this.queue(c, list, variant, run, 'pending');
      if (c.recurrence === 'none') c.status = 'sending';
    }
    c.recipient_count = (c.recipient_count ?? 0) + list.length;
    await this.campaignRepo.save(c);
    return list.length;
  }

  private async queue(c: Campaign, list: SegmentRecipient[], variant: 'a' | 'b' | null, run: number, status: 'pending' | 'held') {
    if (!list.length) return;
    const rows = await this.recipientRepo.save(this.recipientRepo.create(
      list.map((r) => ({ campaign_id: c.id, email: r.email.toLowerCase(), business_name: r.businessName, status, variant, run_number: run })),
    ));
    if (status === 'pending') await this.enqueue(c, rows);
  }

  private async enqueue(c: Campaign, rows: CampaignRecipient[]) {
    await this.campaignQueue.addBulk(rows.map((r) => {
      const templateVariables = { ...(c.template_variables ?? {}), ...(c.recipient_variables?.[r.email] ?? {}) };
      return {
        name: 'send-email',
        data: {
          campaignId: c.id, recipientId: r.id, email: r.email, businessName: r.business_name ?? '',
          templateId: c.template_id, templateVariables, variant: r.variant,
        } as CampaignEmailJobData,
        opts: { attempts: 2, backoff: { type: 'fixed', delay: 5000 }, removeOnComplete: 1000, removeOnFail: 1000 },
      };
    }));
  }

  /** Pick the subject with the better open rate, then send the held rest with it. */
  async decideWinner(c: Campaign): Promise<void> {
    const rows: { variant: string; sent: number; opened: number }[] = await this.dataSource.query(
      `SELECT variant, COUNT(*)::int AS sent, COUNT(opened_at)::int AS opened
         FROM email_send_log WHERE campaign_id = $1 AND variant IS NOT NULL AND status = 'sent' GROUP BY variant`, [c.id],
    );
    const rate = (v: string) => { const r = rows.find((x) => x.variant === v); return r && r.sent ? r.opened / r.sent : 0; };
    c.ab_winner = rate('b') > rate('a') ? 'b' : 'a';
    const held = await this.recipientRepo.find({ where: { campaign_id: c.id, status: 'held' } });
    if (held.length) {
      await this.recipientRepo.update({ id: In(held.map((h) => h.id)) }, { status: 'pending', variant: c.ab_winner });
      held.forEach((h) => { h.status = 'pending'; h.variant = c.ab_winner as 'a' | 'b'; });
      await this.enqueue(c, held);
    }
    c.status = c.recurrence !== 'none' ? 'active' : held.length ? 'sending' : 'sent';
    await this.campaignRepo.save(c);
    this.logger.log(`Campaign ${c.name}: subject ${c.ab_winner.toUpperCase()} wins (A ${(rate('a') * 100).toFixed(1)}% vs B ${(rate('b') * 100).toFixed(1)}%)`);
  }

  /** Runner tick: scheduled/recurring runs that are due, and A/B tests ready to decide. */
  async runDue(): Promise<void> {
    const s = await this.gate.settings();
    if (s.paused) return;
    const now = new Date();
    const due = await this.campaignRepo.find({ where: { status: In(['scheduled', 'active']), next_run_at: LessThanOrEqual(now) } });
    for (const c of due) {
      try { await this.dispatch(c); } catch (err) { this.logger.error(`Campaign ${c.name} run failed: ${(err as Error).message}`); }
    }
    const tests = await this.campaignRepo.find({ where: { status: 'testing', ab_decide_at: LessThanOrEqual(now) } });
    for (const c of tests) {
      try { await this.decideWinner(c); } catch (err) { this.logger.error(`Campaign ${c.name} A/B decision failed: ${(err as Error).message}`); }
    }
  }

  async pause(id: string): Promise<Campaign> {
    const c = await this.get(id);
    if (!['scheduled', 'active'].includes(c.status)) throw new BadRequestException('Only scheduled or recurring campaigns can be paused.');
    c.status = 'paused';
    return this.campaignRepo.save(c);
  }

  async resume(id: string): Promise<Campaign> {
    const c = await this.get(id);
    if (c.status !== 'paused') throw new BadRequestException('Campaign is not paused.');
    c.status = c.recurrence !== 'none' ? 'active' : 'scheduled';
    if (!c.next_run_at || c.next_run_at < new Date()) c.next_run_at = new Date();
    return this.campaignRepo.save(c);
  }

  async cancel(id: string): Promise<Campaign> {
    const c = await this.get(id);
    if (!['draft', 'scheduled', 'active', 'paused', 'testing'].includes(c.status)) {
      throw new BadRequestException('Only campaigns that have not finished can be cancelled.');
    }
    c.status = 'cancelled';
    c.next_run_at = null;
    await this.recipientRepo.update({ campaign_id: id, status: In(['held']) }, { status: 'skipped', error_message: 'campaign cancelled' });
    return this.campaignRepo.save(c);
  }

  getRecipients(id: string): Promise<CampaignRecipient[]> {
    return this.recipientRepo.find({ where: { campaign_id: id }, order: { run_number: 'DESC', status: 'ASC', email: 'ASC' } });
  }

  /** Results from Resend webhooks, per subject variant. */
  async results(id: string) {
    const c = await this.get(id);
    const rows = await this.dataSource.query(
      `SELECT COALESCE(variant, '-') AS variant,
              COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
              COUNT(delivered_at)::int AS delivered, COUNT(opened_at)::int AS opened, COUNT(clicked_at)::int AS clicked,
              COUNT(bounced_at)::int AS bounced, COUNT(complained_at)::int AS complained,
              COUNT(unsubscribed_at)::int AS unsubscribed, COUNT(converted_at)::int AS converted
         FROM email_send_log WHERE campaign_id = $1 GROUP BY 1 ORDER BY 1`, [id],
    );
    const recipients: { status: string; n: number }[] = await this.dataSource.query(
      `SELECT status, COUNT(*)::int AS n FROM campaign_recipients WHERE campaign_id = $1 GROUP BY status`, [id],
    );
    return { campaign: { id: c.id, status: c.status, subject_b: c.subject_b, ab_winner: c.ab_winner, run_count: c.run_count, next_run_at: c.next_run_at }, variants: rows, recipients };
  }
}
