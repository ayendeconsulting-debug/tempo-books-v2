import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, LessThanOrEqual, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { EMAILS, sampleProps, type EmailId } from '@tempo/emails';
import { MailerService } from '../command-center/mailer.service';
import { EmailTemplatesService } from '../command-center/email-templates.service';
import { EmailSendLog } from '../command-center/email-send-log.entity';
import { Lead } from '../command-center/lead.entity';
import { Contact } from './contact.entity';
import { ContactsService } from './contacts.service';
import { GrowthGateService, type GateResult } from './growth-gate.service';
import { Journey, type ConditionCheck, type Goto, type JourneyStep } from './journey.entity';
import { JourneyEnrollment } from './journey-enrollment.entity';
import { GROWTH_EVENTS } from './growth-bus';
import { OnboardingService } from '../onboarding/onboarding.service';
import { SETUP_STEP } from '@tempo/core';

const MAX_STEPS_PER_RUN = 25;
/** Goals that count as a conversion on the emails that led to them. */
const CONVERSION_GOALS = new Set(['payment.succeeded', 'user.signed_up', 'onboarding.completed', 'lead.replied', 'partner.approved']);

export interface JourneyInput {
  name: string;
  description?: string | null;
  trigger_event: string;
  trigger_filter?: Record<string, any> | null;
  goal_events?: string[];
  kind?: Journey['kind'];
  reentry_days?: number | null;
  steps: JourneyStep[];
}

/** Does an event payload match a journey's trigger filter? (plain equality, case-insensitive strings) */
export function matchesFilter(filter: Record<string, any> | null | undefined, vars: Record<string, any>): boolean {
  if (!filter) return true;
  return Object.entries(filter).every(([k, v]) => {
    if (v === null || v === undefined || v === '') return true;
    const have = vars[k];
    if (Array.isArray(v)) return v.map(String).map((x) => x.toLowerCase()).includes(String(have ?? '').toLowerCase());
    return String(have ?? '').toLowerCase() === String(v).toLowerCase();
  });
}

/** Resolve a goto to the next step index (or -1 to exit). */
export function resolveGoto(steps: JourneyStep[], current: number, g: Goto | undefined): number {
  if (!g || g === 'next') return current + 1;
  if (g === 'exit') return -1;
  const i = steps.findIndex((s) => s.id === g.step);
  return i === -1 ? current + 1 : i;
}

/**
 * Phase 40.9 B — journeys. Enrol on trigger events, run steps (send, wait,
 * condition, tag, update lead), exit on goal events. Waits really wait:
 * the next step runs from the growth runner when next_run_at comes due.
 */
@Injectable()
export class JourneysService {
  private readonly logger = new Logger(JourneysService.name);

  constructor(
    @InjectRepository(Journey) private readonly journeyRepo: Repository<Journey>,
    @InjectRepository(JourneyEnrollment) private readonly enrollRepo: Repository<JourneyEnrollment>,
    @InjectRepository(EmailSendLog) private readonly logRepo: Repository<EmailSendLog>,
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    private readonly dataSource: DataSource,
    private readonly contacts: ContactsService,
    private readonly gate: GrowthGateService,
    private readonly mailer: MailerService,
    private readonly templates: EmailTemplatesService,
    private readonly onboarding: OnboardingService,
  ) {}

  /* ── Admin CRUD ─────────────────────────────────────────────────────── */

  list(): Promise<Journey[]> {
    return this.journeyRepo.find({ order: { key: 'ASC', created_at: 'ASC' } });
  }

  async get(id: string): Promise<Journey> {
    const j = await this.journeyRepo.findOne({ where: { id } });
    if (!j) throw new NotFoundException('Journey not found');
    return j;
  }

  validate(input: Partial<JourneyInput>): void {
    if (input.trigger_event !== undefined && !(input.trigger_event in GROWTH_EVENTS)) throw new BadRequestException('Unknown trigger.');
    if (input.goal_events?.some((g) => !(g in GROWTH_EVENTS))) throw new BadRequestException('Unknown goal event.');
    if (input.steps !== undefined) {
      if (!Array.isArray(input.steps) || !input.steps.length) throw new BadRequestException('Add at least one step.');
      if (input.steps.length > 40) throw new BadRequestException('Too many steps (40 max).');
      for (const [i, s] of input.steps.entries()) {
        const n = i + 1;
        if (!s || typeof s !== 'object' || !s.type) throw new BadRequestException(`Step ${n} is not valid.`);
        if (s.type === 'wait' && !(Number(s.minutes) > 0)) throw new BadRequestException(`Step ${n}: wait needs minutes.`);
        if (s.type === 'send' && !s.template_id && !s.template_key && !s.email_id) throw new BadRequestException(`Step ${n}: pick an email to send.`);
        if (s.type === 'send' && s.email_id && !(s.email_id in EMAILS)) throw new BadRequestException(`Step ${n}: unknown email.`);
        if (s.type === 'condition' && !s.check?.kind) throw new BadRequestException(`Step ${n}: pick a condition.`);
      }
    }
  }

  private withIds(steps: JourneyStep[]): JourneyStep[] {
    return steps.map((s) => ({ ...s, id: s.id || randomUUID().slice(0, 8) })) as JourneyStep[];
  }

  async create(input: JourneyInput): Promise<Journey> {
    this.validate(input);
    if (!input.name?.trim()) throw new BadRequestException('Name is required.');
    return this.journeyRepo.save(this.journeyRepo.create({
      name: input.name.trim(), description: input.description ?? null, trigger_event: input.trigger_event,
      trigger_filter: input.trigger_filter ?? null, goal_events: input.goal_events ?? [], kind: input.kind ?? 'marketing',
      reentry_days: input.reentry_days ?? null, steps: this.withIds(input.steps), is_active: false,
    }));
  }

  async update(id: string, input: Partial<JourneyInput>): Promise<Journey> {
    const j = await this.get(id);
    this.validate(input);
    if (input.name !== undefined) j.name = input.name.trim();
    if (input.description !== undefined) j.description = input.description;
    if (input.trigger_event !== undefined) j.trigger_event = input.trigger_event;
    if (input.trigger_filter !== undefined) j.trigger_filter = input.trigger_filter;
    if (input.goal_events !== undefined) j.goal_events = input.goal_events;
    if (input.kind !== undefined) j.kind = input.kind;
    if (input.reentry_days !== undefined) j.reentry_days = input.reentry_days;
    if (input.steps !== undefined) j.steps = this.withIds(input.steps);
    if (j.is_active) await this.assertReady(j);
    return this.journeyRepo.save(j);
  }

  /** A journey can only go live when every template it sends is approved and on. */
  private async assertReady(j: Journey): Promise<void> {
    for (const s of j.steps) {
      if (s.type !== 'send' || s.email_id) continue;
      const t = s.template_id ? await this.templates.findOne(s.template_id).catch(() => null) : await this.templates.findByKey(s.template_key!);
      if (!t) throw new BadRequestException(`A send step uses a template that no longer exists.`);
      if (t.needs_approval) throw new BadRequestException(`"${t.name}" has unapproved AI copy. Approve it in Email templates first.`);
      if (!t.is_active || t.archived_at) throw new BadRequestException(`"${t.name}" is turned off.`);
      if (j.kind === 'cold' && t.category !== 'cold') throw new BadRequestException(`Cold journeys may only send cold templates ("${t.name}" is not).`);
      if (j.kind !== 'cold' && t.category === 'cold') throw new BadRequestException(`"${t.name}" is a cold template and can only be used in a cold journey.`);
    }
  }

  async setActive(id: string, active: boolean, actor?: string): Promise<Journey> {
    const j = await this.get(id);
    if (active) await this.assertReady(j);
    j.is_active = active;
    if (active) { j.activated_at = new Date(); j.activated_by = actor ?? null; }
    return this.journeyRepo.save(j);
  }

  async remove(id: string): Promise<void> {
    const j = await this.get(id);
    if (j.key) throw new BadRequestException('Prebuilt journeys can be turned off but not deleted.');
    await this.journeyRepo.remove(j);
  }

  /* ── Events ─────────────────────────────────────────────────────────── */

  /** Exit active enrollments whose goal this event meets. */
  async applyGoals(contact: Contact, type: string): Promise<number> {
    const active = await this.enrollRepo.find({ where: { contact_id: contact.id, status: 'active' } });
    if (!active.length) return 0;
    const journeys = await this.journeyRepo.find({ where: { id: In([...new Set(active.map((e) => e.journey_id))]) } });
    let exited = 0;
    for (const e of active) {
      const j = journeys.find((x) => x.id === e.journey_id);
      if (!j) continue;
      const unsub = type === 'contact.unsubscribed' && j.kind !== 'transactional';
      if (!unsub && !(j.goal_events ?? []).includes(type)) continue;
      await this.finish(e, 'exited', unsub ? 'unsubscribed' : `goal: ${type}`);
      if (CONVERSION_GOALS.has(type)) {
        await this.logRepo.createQueryBuilder().update().set({ converted_at: () => 'now()' })
          .where('journey_id = :j AND contact_id = :c AND converted_at IS NULL', { j: j.id, c: contact.id }).execute();
      }
      exited++;
    }
    return exited;
  }

  /** Enrol a contact in every live journey this event triggers. */
  async trigger(contact: Contact, type: string, vars: Record<string, any>): Promise<number> {
    const journeys = await this.journeyRepo.find({ where: { trigger_event: type, is_active: true } });
    let n = 0;
    for (const j of journeys) {
      if (!matchesFilter(j.trigger_filter, vars)) continue;
      if (await this.enroll(j, contact, vars)) n++;
    }
    return n;
  }

  /** force: admin test run (ignores re-entry; ends any active run for this contact first). */
  async enroll(j: Journey, contact: Contact, vars: Record<string, any>, opts: { force?: boolean } = {}): Promise<JourneyEnrollment | null> {
    const previous = await this.enrollRepo.find({ where: { journey_id: j.id, contact_id: contact.id }, order: { enrolled_at: 'DESC' }, take: 1 });
    const last = previous[0];
    if (opts.force) {
      if (last?.status === 'active') await this.finish(last, 'exited', 'replaced by a test run');
    } else {
      if (last?.status === 'active') return null;
      if (last && (j.reentry_days === null || last.enrolled_at.getTime() > Date.now() - j.reentry_days * 86_400_000)) return null;
    }
    const e = await this.enrollRepo.save(this.enrollRepo.create({
      journey_id: j.id, contact_id: contact.id, email: contact.email, status: 'active', step_index: 0, next_run_at: new Date(), vars,
    }));
    await this.advance(e, j).catch((err) => this.logger.error(`Journey ${j.name} step failed: ${(err as Error).message}`));
    return e;
  }

  /* ── Runner ─────────────────────────────────────────────────────────── */

  /** Run every enrollment that is due (called by the growth runner). */
  async runDue(limit = 200): Promise<number> {
    const due = await this.enrollRepo.find({
      where: { status: 'active', next_run_at: LessThanOrEqual(new Date()) },
      order: { next_run_at: 'ASC' }, take: limit,
    });
    if (!due.length) return 0;
    const journeys = await this.journeyRepo.find({ where: { id: In([...new Set(due.map((e) => e.journey_id))]) } });
    let ran = 0;
    for (const e of due) {
      const j = journeys.find((x) => x.id === e.journey_id);
      if (!j || (!j.is_active && !e.vars?.__test)) continue; // turned-off journeys hold their contacts (test runs continue)
      try { await this.advance(e, j); ran++; } catch (err) {
        e.last_error = (err as Error).message.slice(0, 490);
        e.next_run_at = new Date(Date.now() + 15 * 60_000);
        await this.enrollRepo.save(e);
      }
    }
    return ran;
  }

  private async finish(e: JourneyEnrollment, status: 'completed' | 'exited', reason: string | null) {
    e.status = status;
    e.exit_reason = reason;
    e.finished_at = new Date();
    e.next_run_at = null;
    await this.enrollRepo.save(e);
  }

  async advance(e: JourneyEnrollment, j: Journey): Promise<void> {
    const contact = await this.contacts.findById(e.contact_id);
    if (!contact) return this.finish(e, 'exited', 'contact removed');
    const settings = await this.gate.settings();

    for (let guard = 0; guard < MAX_STEPS_PER_RUN; guard++) {
      const step = j.steps[e.step_index];
      if (!step) return this.finish(e, 'completed', null);

      switch (step.type) {
        case 'wait': {
          const ms = Math.max(1000, step.minutes * 60_000 * (settings.wait_scale > 0 ? settings.wait_scale : 1));
          e.step_index += 1;
          e.next_run_at = new Date(Date.now() + ms);
          await this.enrollRepo.save(e);
          return;
        }
        case 'send': {
          const kind = j.kind;
          // Admin test runs (to the admin's own address) skip consent and timing rules.
          const g: GateResult = e.vars?.__test ? { ok: true } : await this.gate.check(contact, kind, new Date(), settings);
          if (!g.ok) {
            if (g.stop) return this.finish(e, 'exited', g.reason ?? 'blocked');
            e.next_run_at = g.retryAt ?? new Date(Date.now() + 3_600_000);
            e.last_error = `waiting: ${g.reason}`;
            await this.enrollRepo.save(e);
            return;
          }
          await this.send(e, j, step, contact);
          if (kind !== 'transactional' && !e.vars?.__test) await this.contacts.touchMarketing(contact.id);
          e.step_index += 1;
          e.last_error = null;
          break;
        }
        case 'condition': {
          const ok = await this.evaluate(step.check, contact, e);
          const next = resolveGoto(j.steps, e.step_index, ok ? step.if_true : step.if_false ?? 'exit');
          if (next === -1) return this.finish(e, 'exited', `condition: ${step.check.kind} was ${ok}`);
          e.step_index = next;
          break;
        }
        case 'tag':
          await this.contacts.tag(contact.id, step.add, step.remove);
          e.step_index += 1;
          break;
        case 'update_lead':
          if (contact.lead_id) await this.leadRepo.update(contact.lead_id, { status: step.status as any });
          e.step_index += 1;
          break;
        default:
          e.step_index += 1;
      }
      await this.enrollRepo.save(e);
    }
    // Loop guard hit (e.g. a condition that jumps back without a wait).
    e.next_run_at = new Date(Date.now() + 60 * 60_000);
    e.last_error = 'too many steps without a wait';
    await this.enrollRepo.save(e);
  }

  private async send(e: JourneyEnrollment, j: Journey, step: Extract<JourneyStep, { type: 'send' }>, contact: Contact) {
    const app = this.mailer.appUrl();
    const meta = { journey_id: j.id, journey_step_id: step.id, contact_id: contact.id };
    const base = {
      first_name: contact.first_name || 'there', last_name: contact.last_name ?? '', company: contact.company ?? '',
      app_url: app, ...e.vars,
    };
    if (step.email_id) {
      const sample = e.vars?.__test ? (sampleProps(step.email_id as EmailId) as Record<string, any>) : {};
      const props: Record<string, any> = { ...sample, ...e.vars, ...(step.props ?? {}) };
      if (!props.firstName || props.firstName === 'there') props.firstName = contact.first_name || 'there';
      if (step.email_id === 'setup_nudge' && !e.vars?.__test) Object.assign(props, await this.setupNudgeProps(e, contact, app));
      const r = await this.mailer.send(step.email_id as EmailId, contact.email, props as never, {
        trigger: `journey:${j.key ?? j.id}`, meta, unsubscribeCategory: j.kind === 'cold' ? 'cold' : j.kind === 'marketing' ? 'tips' : undefined,
      });
      if (r.status === 'failed') throw new Error(r.error ?? 'send failed');
      return;
    }
    const t = step.template_id ? await this.templates.findSendable(step.template_id) : await this.templates.findByKey(step.template_key!);
    if (!t || !t.blocks?.length) throw new Error('Template missing');
    if (!t.is_active || t.needs_approval) throw new Error(`Template ${t.name} is off or unapproved`);
    const variant: 'a' | 'b' = step.subject_b ? ((step as any).winner ?? (Math.random() < 0.5 ? 'a' : 'b')) : 'a';
    const subject = variant === 'b' && step.subject_b ? step.subject_b : t.subject;
    const r = await this.mailer.sendBlocks(t.name, contact.email, { ...t, subject, blocks: t.blocks }, base, {
      trigger: `journey:${j.key ?? j.id}`, unsubscribeCategory: t.category, meta: { ...meta, variant: step.subject_b ? variant : null },
    });
    if (r.status === 'failed') throw new Error(r.error ?? 'send failed');
  }

  /**
   * Phase 40.10 — the nudge names the next open checklist step (not a fixed
   * one), so the email always matches what the person still has to do.
   */
  private async setupNudgeProps(e: JourneyEnrollment, contact: Contact, app: string): Promise<Record<string, any>> {
    const businessId = (e.vars?.business_id as string) || contact.business_id;
    const p = businessId ? await this.onboarding.progress(businessId) : null;
    if (!p || !p.next) throw new Error('No open setup step to nudge');
    const step = SETUP_STEP[p.next];
    return {
      stepTitle: step.title, stepWhy: step.why, ctaLabel: step.cta,
      ctaUrl: `${app}${step.href}`, homeUrl: `${app}/dashboard`, done: p.done, total: p.total,
    };
  }

  async evaluate(check: ConditionCheck, contact: Contact, e: JourneyEnrollment): Promise<boolean> {
    const businessId = (e.vars?.business_id as string) || contact.business_id;
    const one = async (sql: string, params: unknown[]) => Number((await this.dataSource.query(sql, params))[0]?.n ?? 0) > 0;
    switch (check.kind) {
      case 'has_bank':
        return !!businessId && one(`SELECT COUNT(*)::int AS n FROM plaid_items WHERE business_id = $1 AND is_deleted = false`, [businessId]);
      case 'is_paying':
        return !!businessId && one(`SELECT COUNT(*)::int AS n FROM subscriptions WHERE business_id = $1 AND status = 'active' AND is_comp = false`, [businessId]);
      case 'past_due':
        return !!businessId && one(`SELECT COUNT(*)::int AS n FROM subscriptions WHERE business_id = $1 AND status IN ('past_due','read_only')`, [businessId]);
      case 'plan_is':
        return !!businessId && one(`SELECT COUNT(*)::int AS n FROM subscriptions WHERE business_id = $1 AND plan::text = $2`, [businessId, check.value]);
      case 'has_tag':
        return (contact.tags ?? []).includes(check.value);
      case 'autopilot_active':
        return !!businessId && one(`SELECT COUNT(*)::int AS n FROM autopilot_events WHERE business_id = $1 AND created_at >= now() - INTERVAL '14 days'`, [businessId]);
      case 'setup_complete': {
        if (!businessId) return true;
        const p = await this.onboarding.progress(businessId);
        // No live plan (cancelled, never paid): nothing to nudge, treat as done.
        return !p || p.complete || p.finished;
      }
      case 'opened_previous':
      case 'clicked_previous': {
        const col = check.kind === 'opened_previous' ? 'opened_at' : 'clicked_at';
        const rows = await this.dataSource.query(
          `SELECT ${col} AS at FROM email_send_log WHERE journey_id = $1 AND contact_id = $2 ORDER BY sent_at DESC LIMIT 1`,
          [e.journey_id, contact.id],
        );
        return !!rows[0]?.at;
      }
      default:
        return false;
    }
  }

  enrollments(journeyId: string, status?: string) {
    return this.enrollRepo.find({
      where: { journey_id: journeyId, ...(status ? { status: status as JourneyEnrollment['status'] } : {}) },
      order: { enrolled_at: 'DESC' }, take: 200,
    });
  }

  /* ── Results ────────────────────────────────────────────────────────── */

  async stats() {
    const enroll: { journey_id: string; active: number; completed: number; exited: number; total: number; goals: number }[] = await this.dataSource.query(
      `SELECT journey_id,
              COUNT(*) FILTER (WHERE status = 'active')::int AS active,
              COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
              COUNT(*) FILTER (WHERE status = 'exited')::int AS exited,
              COUNT(*) FILTER (WHERE exit_reason LIKE 'goal:%')::int AS goals,
              COUNT(*)::int AS total
         FROM journey_enrollments GROUP BY journey_id`,
    );
    const sends = await this.sendStats('journey_id');
    return { enrollments: enroll, sends };
  }

  /** Delivered/opened/clicked/bounced/unsubscribed/converted per journey step (or campaign). */
  async sendStats(groupCol: 'journey_id' | 'campaign_id', id?: string) {
    const extra = groupCol === 'journey_id' ? ', journey_step_id AS step_id, variant' : ', variant';
    const group = groupCol === 'journey_id' ? `${groupCol}, journey_step_id, variant` : `${groupCol}, variant`;
    return this.dataSource.query(
      `SELECT ${groupCol} AS id ${extra},
              COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
              COUNT(delivered_at)::int AS delivered, COUNT(opened_at)::int AS opened, COUNT(clicked_at)::int AS clicked,
              COUNT(bounced_at)::int AS bounced, COUNT(complained_at)::int AS complained,
              COUNT(unsubscribed_at)::int AS unsubscribed, COUNT(converted_at)::int AS converted,
              COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
              COUNT(*) FILTER (WHERE status LIKE 'skipped%')::int AS skipped
         FROM email_send_log WHERE ${groupCol} IS NOT NULL ${id ? `AND ${groupCol} = $1` : ''}
        GROUP BY ${group}`,
      id ? [id] : [],
    );
  }

  /** Subject A/B on journey steps: after 100 sends per variant, keep the better open rate. */
  async decideStepWinners(): Promise<void> {
    const rows: { journey_id: string; step_id: string; variant: string; sent: number; opened: number }[] = await this.dataSource.query(
      `SELECT journey_id, journey_step_id AS step_id, variant, COUNT(*)::int AS sent, COUNT(opened_at)::int AS opened
         FROM email_send_log WHERE journey_id IS NOT NULL AND variant IS NOT NULL AND status = 'sent'
        GROUP BY journey_id, journey_step_id, variant`,
    );
    const byStep = new Map<string, typeof rows>();
    for (const r of rows) byStep.set(`${r.journey_id}:${r.step_id}`, [...(byStep.get(`${r.journey_id}:${r.step_id}`) ?? []), r]);
    for (const [key, vs] of byStep) {
      const a = vs.find((v) => v.variant === 'a');
      const b = vs.find((v) => v.variant === 'b');
      if (!a || !b || a.sent < 100 || b.sent < 100) continue;
      const [journeyId, stepId] = key.split(':');
      const j = await this.journeyRepo.findOne({ where: { id: journeyId } });
      const step = j?.steps.find((s) => s.id === stepId) as any;
      if (!j || !step || step.winner) continue;
      step.winner = b.opened / b.sent > a.opened / a.sent ? 'b' : 'a';
      await this.journeyRepo.save(j);
      this.logger.log(`Journey ${j.name}: subject ${step.winner.toUpperCase()} wins step ${stepId}`);
    }
  }
}
