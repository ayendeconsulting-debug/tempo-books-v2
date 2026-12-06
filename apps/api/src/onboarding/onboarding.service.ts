import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  SETUP_STEP, TIP_PAGES, buildSampleBusiness, effectiveSampleMode, isPlan, summarizeSetup,
  type Plan, type SampleBusiness, type SetupProgress, type SetupStepId, type TipPage,
} from '@tempo/core';
import { GrowthBus } from '../growth/growth-bus';
import { OnboardingProgress } from './onboarding-progress.entity';
import { UserPageTip } from './user-page-tip.entity';
import { summarizeActivation, type ActivationReport } from './activation';
import { EMPTY_SIGNALS, detectDone, hasRealData, mergeDone, type SetupSignals } from './setup-rules';

/**
 * Phase 40.10 — guided first steps.
 *
 * Steps complete from real data (bank connected, invoice sent, budget set...),
 * read fresh every time the checklist is asked for, so a step ticks the
 * moment the action is done without anyone ticking it by hand. The time each
 * step was first seen done is kept for the admin drop-off numbers.
 */
@Injectable()
export class OnboardingService {
  constructor(
    @InjectRepository(OnboardingProgress) private readonly repo: Repository<OnboardingProgress>,
    @InjectRepository(UserPageTip) private readonly tipRepo: Repository<UserPageTip>,
    private readonly dataSource: DataSource,
    private readonly bus: GrowthBus,
  ) {}

  /* ── Reading ───────────────────────────────────────────────────────── */

  async planOf(businessId: string): Promise<{ plan: Plan | null; email: string | null }> {
    const [row] = await this.dataSource.query(
      `SELECT plan::text AS plan, status::text AS status, customer_email FROM subscriptions WHERE business_id = $1 LIMIT 1`,
      [businessId],
    );
    const live = row && row.status !== 'incomplete';
    return { plan: live && isPlan(row.plan) ? row.plan : null, email: row?.customer_email ?? null };
  }

  /** Facts from real data, in one round trip. Sample data is never stored, so it is never counted. */
  async signals(businessId: string): Promise<SetupSignals> {
    const [r] = await this.dataSource.query(
      `SELECT
         EXISTS (SELECT 1 FROM plaid_items WHERE business_id = $1 AND is_deleted = false) AS has_bank,
         EXISTS (SELECT 1 FROM import_batches WHERE business_id = $1 AND status = 'completed') AS has_import,
         EXISTS (SELECT 1 FROM raw_transactions WHERE business_id = $1) AS has_txns,
         (SELECT COUNT(*)::int FROM raw_transactions WHERE business_id = $1 AND status NOT IN ('ignored', 'duplicate')) AS txn_count,
         (SELECT COUNT(*)::int FROM (
             SELECT raw_transaction_id AS id FROM autopilot_events
              WHERE business_id = $1 AND action IN ('confirmed', 'corrected') AND raw_transaction_id IS NOT NULL
             UNION
             SELECT raw_transaction_id FROM classified_transactions
              WHERE business_id = $1 AND classification_method IN ('manual', 'split')
             UNION
             SELECT id FROM raw_transactions
              WHERE business_id = $1 AND personal_category_id IS NOT NULL AND COALESCE(autopilot_action, '') <> 'auto_posted'
           ) r) AS reviewed,
         EXISTS (SELECT 1 FROM budget_categories WHERE business_id = $1 AND is_active = true AND monthly_target > 0) AS budget,
         EXISTS (SELECT 1 FROM savings_goals WHERE business_id = $1) AS goal,
         COALESCE((SELECT jsonb_array_length(CASE WHEN jsonb_typeof(settings->'confirmed_detections') = 'array'
                                                   THEN settings->'confirmed_detections' ELSE '[]'::jsonb END) > 0
                     FROM businesses WHERE id = $1), false) AS reminders,
         EXISTS (SELECT 1 FROM autopilot_events WHERE business_id = $1 AND action = 'paused' AND detail->>'by' = 'user') AS autopilot_chosen,
         EXISTS (SELECT 1 FROM invoices WHERE business_id = $1 AND status NOT IN ('draft', 'void')) AS invoice_sent,
         EXISTS (SELECT 1 FROM invoices WHERE business_id = $1 AND status <> 'void') AS invoice_any,
         EXISTS (SELECT 1 FROM ar_ap_records WHERE business_id = $1 AND type = 'payable' AND status <> 'void') AS bill_any,
         (EXISTS (SELECT 1 FROM mileage_logs WHERE business_id = $1) OR EXISTS (SELECT 1 FROM documents WHERE business_id = $1)) AS trip_or_receipt,
         EXISTS (SELECT 1 FROM team_members WHERE business_id = $1 AND role = 'accountant' AND status IN ('pending', 'active')) AS accountant,
         EXISTS (SELECT 1 FROM journal_entries WHERE business_id = $1 AND je_type = 'Opening Balance') AS opening,
         COALESCE((SELECT COALESCE(hst_registration_number, '') <> '' AND hst_reporting_frequency IS NOT NULL
                     FROM businesses WHERE id = $1), false) AS hst`,
      [businessId],
    );
    return { ...EMPTY_SIGNALS, ...(r ?? {}), txn_count: Number(r?.txn_count ?? 0), reviewed: Number(r?.reviewed ?? 0) };
  }

  private async row(businessId: string): Promise<OnboardingProgress> {
    const found = await this.repo.findOne({ where: { business_id: businessId } });
    if (found) return found;
    await this.repo.createQueryBuilder().insert().into(OnboardingProgress)
      .values({ business_id: businessId }).orIgnore().execute();
    return (await this.repo.findOne({ where: { business_id: businessId } }))!;
  }

  /**
   * The checklist for this business, with steps read fresh from real data.
   * Also: records newly done steps, switches sample data off once real data
   * exists, and fires setup.completed once (it ends the onboarding journey).
   */
  async progress(businessId: string): Promise<SetupProgress | null> {
    const { plan, email } = await this.planOf(businessId);
    if (!plan) return null;
    const [row, sig] = await Promise.all([this.row(businessId), this.signals(businessId)]);
    const now = new Date();

    const merged = mergeDone(row.steps ?? {}, detectDone(plan, sig), now);
    const patch: Partial<OnboardingProgress> = {};
    if (merged.changed) patch.steps = merged.steps;
    if (row.plan !== plan) patch.plan = plan;

    const sample = effectiveSampleMode(row.sample_mode, hasRealData(sig));
    if (sample.autoClear) { patch.sample_mode = false; patch.sample_cleared_at = now; }

    const summary = summarizeSetup(plan, merged.steps as Partial<Record<SetupStepId, string>>);
    if (Object.keys(patch).length) await this.repo.update({ business_id: businessId }, patch);

    if (summary.complete && !row.completed_at) {
      // Conditional, so two loads at once still fire setup.completed only once.
      const res = await this.dataSource.query(
        `UPDATE onboarding_progress SET completed_at = now() WHERE business_id = $1 AND completed_at IS NULL RETURNING business_id`,
        [businessId],
      );
      const rows = Array.isArray(res?.[0]) ? res[0] : res;
      if (rows?.length && email) this.bus.emit('setup.completed', { email, business_id: businessId, plan });
    }

    return {
      plan,
      ...summary,
      hidden: !!row.hidden_at,
      finished: !!row.finished_at,
      sample: { active: sample.active, available: sample.available },
    };
  }

  /* ── Changes ───────────────────────────────────────────────────────── */

  /** Visit steps (e.g. "see your tax estimate") complete when the screen is opened. */
  async markVisit(businessId: string, stepId: string): Promise<SetupProgress | null> {
    const step = SETUP_STEP[stepId as SetupStepId];
    if (!step || step.completion !== 'visit') throw new BadRequestException('Not a visit step');
    const row = await this.row(businessId);
    if (!row.steps?.[stepId]) {
      await this.dataSource.query(
        `UPDATE onboarding_progress SET steps = steps || jsonb_build_object($2::text, $3::text), updated_at = now()
          WHERE business_id = $1 AND NOT (steps ? $2)`,
        [businessId, stepId, new Date().toISOString()],
      );
    }
    return this.progress(businessId);
  }

  async setHidden(businessId: string, hidden: boolean): Promise<SetupProgress | null> {
    await this.row(businessId);
    await this.repo.update({ business_id: businessId }, { hidden_at: hidden ? new Date() : null });
    return this.progress(businessId);
  }

  /** Close the "You're all set" card for good. Only once every required step is done. */
  async finish(businessId: string): Promise<SetupProgress | null> {
    const p = await this.progress(businessId);
    if (!p) return null;
    if (!p.complete) throw new BadRequestException('Finish the remaining steps first.');
    await this.repo.update({ business_id: businessId }, { finished_at: new Date() });
    return { ...p, finished: true };
  }

  /* ── Sample data ───────────────────────────────────────────────────── */

  async setSample(businessId: string, on: boolean): Promise<SetupProgress | null> {
    const row = await this.row(businessId);
    if (on) {
      if (hasRealData(await this.signals(businessId))) {
        throw new BadRequestException('Sample data is only for before your bank is connected. Your real numbers are already here.');
      }
      await this.repo.update({ business_id: businessId }, { sample_mode: true, sample_started_at: new Date() });
    } else if (row.sample_mode) {
      await this.repo.update({ business_id: businessId }, { sample_mode: false, sample_cleared_at: new Date() });
    }
    return this.progress(businessId);
  }

  /**
   * The example business, only while sample mode is on and there is no real
   * data. Returns null otherwise, so callers fall back to the real numbers.
   */
  async sampleData(businessId: string): Promise<SampleBusiness | null> {
    const row = await this.repo.findOne({ where: { business_id: businessId } });
    if (!row?.sample_mode) return null;
    const p = await this.progress(businessId); // also auto-clears when real data arrived
    if (!p?.sample.active) return null;
    return buildSampleBusiness(p.plan);
  }

  /* ── Admin: activation ─────────────────────────────────────────────── */

  /**
   * Activation for businesses that signed up in the last `days` days (null =
   * all time). Activated = Basic: set a budget; Pro/Business: first
   * transactions posted. The rate counts activation within 7 days, among
   * businesses at least 7 days old. Comp/demo and unpaid businesses are left out.
   */
  async activation(days: number | null): Promise<ActivationReport> {
    const rows: { business_id: string; plan: Plan; created_at: Date; activated_at: Date | null; steps: Record<string, string> | null }[] =
      await this.dataSource.query(
        `SELECT b.id AS business_id, s.plan::text AS plan, b.created_at, op.steps,
                CASE WHEN s.plan::text = 'basic'
                     THEN (op.steps->>'set_budget')::timestamptz
                     ELSE (SELECT MIN(COALESCE(je.posted_at, je.created_at)) FROM journal_entries je
                            WHERE je.business_id = b.id AND je.status IN ('posted', 'locked'))
                END AS activated_at
           FROM businesses b
           JOIN subscriptions s ON s.business_id = b.id
           LEFT JOIN onboarding_progress op ON op.business_id = b.id
          WHERE b.deleted_at IS NULL AND s.status <> 'incomplete' AND s.is_comp = false
            AND ($1::int IS NULL OR b.created_at >= now() - make_interval(days => $1::int))`,
        [days],
      );
    return summarizeActivation(rows, new Date());
  }

  /* ── Page tips (per user) ──────────────────────────────────────────── */

  async dismissedTips(userId: string): Promise<TipPage[]> {
    const rows = await this.tipRepo.find({ where: { user_id: userId }, select: ['page'] });
    return rows.map((r) => r.page as TipPage).filter((p) => TIP_PAGES.includes(p));
  }

  async dismissTip(userId: string, page: string): Promise<TipPage[]> {
    if (!TIP_PAGES.includes(page as TipPage)) throw new BadRequestException('Unknown page');
    await this.tipRepo.createQueryBuilder().insert().into(UserPageTip)
      .values({ user_id: userId, page }).orIgnore().execute();
    return this.dismissedTips(userId);
  }

  async resetTips(userId: string): Promise<TipPage[]> {
    await this.tipRepo.delete({ user_id: userId });
    return [];
  }
}
