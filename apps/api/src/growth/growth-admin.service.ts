import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { EMAILS, validateBlocks, type Block } from '@tempo/emails';
import { LlmService } from '../ai/services/llm.service';
import { EmailTemplatesService } from '../command-center/email-templates.service';
import { ClerkAdminLookup } from '../admin/console/clerk-admin';
import { ContactsService } from './contacts.service';
import { GrowthGateService, startOfTodayToronto } from './growth-gate.service';
import { GrowthSettings } from './growth-settings.entity';
import { GROWTH_EVENTS } from './growth-bus';
import { JourneysService } from './journeys.service';

const SETTINGS_FIELDS: (keyof GrowthSettings)[] = [
  'paused', 'daily_cap', 'marketing_gap_days', 'window_start_hour', 'window_end_hour', 'default_timezone',
  'large_send_threshold', 'wait_scale', 'test_mode', 'bank_reminder_days', 'lead_lost_days',
];

const CONDITIONS = [
  { kind: 'has_bank', label: 'Has connected a bank' },
  { kind: 'is_paying', label: 'Is a paying customer' },
  { kind: 'past_due', label: 'Payment is past due' },
  { kind: 'plan_is', label: 'Plan is…', needsValue: true },
  { kind: 'has_tag', label: 'Has tag…', needsValue: true },
  { kind: 'opened_previous', label: 'Opened the previous email' },
  { kind: 'clicked_previous', label: 'Clicked the previous email' },
  { kind: 'autopilot_active', label: 'Autopilot active in last 14 days' },
  { kind: 'setup_complete', label: 'Getting started checklist finished' },
];

/** Phase 40.9 B — admin side of growth: settings, overview, AI drafts, test runs. */
@Injectable()
export class GrowthAdminService {
  constructor(
    @InjectRepository(GrowthSettings) private readonly settingsRepo: Repository<GrowthSettings>,
    private readonly dataSource: DataSource,
    private readonly gate: GrowthGateService,
    private readonly contacts: ContactsService,
    private readonly journeys: JourneysService,
    private readonly templates: EmailTemplatesService,
    private readonly llm: LlmService,
    private readonly clerk: ClerkAdminLookup,
  ) {}

  settings() {
    return this.gate.settings();
  }

  async updateSettings(patch: Partial<GrowthSettings>, actor?: string): Promise<GrowthSettings> {
    const s = await this.gate.settings();
    for (const k of SETTINGS_FIELDS) {
      if (patch[k] === undefined) continue;
      (s as any)[k] = patch[k];
    }
    const int = (v: number, lo: number, hi: number, name: string) => {
      if (!Number.isFinite(v) || v < lo || v > hi) throw new BadRequestException(`${name} must be between ${lo} and ${hi}.`);
    };
    int(s.daily_cap, 0, 100_000, 'Daily cap');
    int(s.marketing_gap_days, 0, 30, 'Days between marketing emails');
    int(s.window_start_hour, 0, 23, 'Window start');
    int(s.window_end_hour, 1, 24, 'Window end');
    if (s.window_end_hour <= s.window_start_hour) throw new BadRequestException('The sending window must end after it starts.');
    int(s.large_send_threshold, 1, 100_000, 'Large send threshold');
    if (!(s.wait_scale > 0 && s.wait_scale <= 1)) throw new BadRequestException('Wait scale must be above 0 and at most 1.');
    int(s.bank_reminder_days, 1, 60, 'Bank reminder days');
    int(s.lead_lost_days, 7, 365, 'Lead lost days');
    try { new Intl.DateTimeFormat('en-CA', { timeZone: s.default_timezone }); } catch { throw new BadRequestException('Unknown time zone.'); }
    s.updated_by = actor ?? null;
    return this.settingsRepo.save(s);
  }

  /** What the journey builder can pick from. */
  catalog() {
    return {
      events: Object.entries(GROWTH_EVENTS).map(([key, label]) => ({ key, label })),
      conditions: CONDITIONS,
      emails: Object.entries(EMAILS).map(([id, e]) => ({ id, name: e.name, category: e.category })),
    };
  }

  async overview() {
    const s = await this.gate.settings();
    const [consent] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE unsubscribed_at IS NULL AND bounced_at IS NULL AND complained_at IS NULL AND (
                 consent_type = 'express' OR (consent_type IN ('implied_inquiry','implied_purchase') AND consent_expires_at > now())))::int AS mailable,
              COUNT(*) FILTER (WHERE consent_type = 'express')::int AS express,
              COUNT(*) FILTER (WHERE consent_type IN ('implied_inquiry','implied_purchase') AND consent_expires_at > now())::int AS implied,
              COUNT(*) FILTER (WHERE consent_type IN ('implied_inquiry','implied_purchase') AND consent_expires_at <= now())::int AS expired,
              COUNT(*) FILTER (WHERE consent_type = 'cold')::int AS cold,
              COUNT(unsubscribed_at)::int AS unsubscribed, COUNT(bounced_at)::int AS bounced
         FROM contacts`,
    );
    const sentToday = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM contacts WHERE last_marketing_at >= $1`, [startOfTodayToronto()],
    );
    const [journeys] = await this.dataSource.query(
      `SELECT COUNT(*) FILTER (WHERE is_active)::int AS live, COUNT(*)::int AS total FROM journeys`,
    );
    const [enrolled] = await this.dataSource.query(`SELECT COUNT(*)::int AS n FROM journey_enrollments WHERE status = 'active'`);
    return {
      paused: s.paused, test_mode: s.test_mode, wait_scale: s.wait_scale,
      daily_cap: s.daily_cap, marketing_sent_today: sentToday[0]?.n ?? 0,
      contacts: consent, journeys, active_enrollments: enrolled?.n ?? 0,
    };
  }

  contactsList(q: string | undefined, limit = 50, offset = 0) {
    return this.contacts.list(q?.trim() || undefined, Math.min(200, Math.max(1, limit)), Math.max(0, offset));
  }

  /**
   * AI drafts copy for a marketing template. The result is saved with
   * needs_approval = true: it cannot be sent, and no journey using it can
   * go live, until a person approves it in Email templates.
   */
  async aiDraft(input: { brief: string; category?: 'tips' | 'broadcasts' | 'partnership' | 'cold'; name?: string }) {
    const brief = (input.brief ?? '').trim();
    if (brief.length < 10) throw new BadRequestException('Describe the email in a sentence or two.');
    const category = input.category ?? 'tips';
    const system = `You write short, plain marketing emails for Tempo Books, a Canadian bookkeeping app for small businesses.
Voice: warm, direct, specific, Canadian spelling, no hype, no exclamation marks, no emojis. Under 140 words.
Variables you may use: {{first_name}}, {{company}}, {{app_url}}. Links must start with {{app_url}} or https://.
Respond with ONLY JSON: {"subject": "...", "preview": "...", "blocks": [ {"type":"heading","text":"..."} | {"type":"text","text":"... (**bold** and [link](url) allowed)"} | {"type":"button","label":"...","url":"..."} ]}.
Use 2 to 5 blocks and at most one button.`;
    const raw = await this.llm.complete(system, `Category: ${category}. Brief: ${brief}`);
    let parsed: { subject?: string; preview?: string; blocks?: Block[] };
    try {
      parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    } catch {
      throw new BadRequestException('The AI draft could not be read. Try again.');
    }
    const blocks = (parsed.blocks ?? []).slice(0, 6);
    const err = validateBlocks(blocks);
    if (err || !parsed.subject) throw new BadRequestException(`The AI draft was not usable${err ? `: ${err}` : ''}. Try again.`);
    const base = (input.name || `ai_${category}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 70);
    let name = base;
    for (let i = 2; await this.templates.findAll(true).then((all) => all.some((t) => t.name === name)); i++) name = `${base}_${i}`;
    return this.templates.create({
      name, subject: parsed.subject.slice(0, 200), preview: parsed.preview?.slice(0, 200), blocks, category,
      description: `AI draft: ${brief.slice(0, 200)}`,
    }, undefined, { needsApproval: true });
  }

  /**
   * Run a journey on the signed-in admin's own address (test mode): the
   * consent and timing gates are skipped for this enrollment only, and
   * waits follow the wait-scale setting so a 3-day journey can run in minutes.
   */
  async testEnroll(journeyId: string, userId: string | undefined, vars: Record<string, any> = {}) {
    const u = userId ? await this.clerk.getUser(userId) : null;
    if (!u?.email) throw new BadRequestException('Could not find your email address.');
    const j = await this.journeys.get(journeyId);
    const contact = await this.contacts.upsert({ email: u.email, first_name: u.name?.split(' ')[0] || null });
    const e = await this.journeys.enroll(j, contact, { ...vars, email: u.email, __test: true }, { force: true });
    return { to: u.email, enrollment_id: e?.id ?? null };
  }
}
