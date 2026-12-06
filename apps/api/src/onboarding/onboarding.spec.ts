import {
  FIRST_REVIEW_TARGET, PLANS, SAMPLE_ID_PREFIX, SETUP_STEPS, buildSampleBusiness, effectiveSampleMode, hasFeature,
  isSampleId, setupStepsFor, summarizeSetup, tipPageFor, PAGE_TIPS, TIP_PAGES,
} from '@tempo/core';
import { EMPTY_SIGNALS, detectDone, hasRealData, mergeDone, reviewedEnough, type SetupSignals } from './setup-rules';
import { OnboardingService } from './onboarding.service';
import { median, summarizeActivation } from './activation';
import { buildSetupContext } from '../ai/services/chat.service';

const sig = (over: Partial<SetupSignals> = {}): SetupSignals => ({ ...EMPTY_SIGNALS, ...over });

describe('setup checklist: steps per plan', () => {
  it('each plan has its own checklist and every step screen is on the plan', () => {
    expect(SETUP_STEPS.basic.map((s) => s.id)).toEqual(['connect_bank', 'confirm_first_sorted', 'set_budget', 'create_goal', 'payment_reminders']);
    expect(SETUP_STEPS.pro.map((s) => s.id)).toEqual(['connect_bank', 'mark_business_personal', 'autopilot_mode', 'first_invoice', 'trip_or_receipt', 'tax_estimate', 'invite_accountant']);
    expect(SETUP_STEPS.business.map((s) => s.id)).toEqual(['connect_business_accounts', 'check_chart', 'opening_balances', 'hst_setup', 'invoice_or_bill', 'autopilot_mode', 'invite_accountant']);
    for (const plan of PLANS) {
      // No step was dropped by the entitlements check.
      expect(setupStepsFor(plan)).toHaveLength(SETUP_STEPS[plan].length);
      for (const s of SETUP_STEPS[plan]) if (s.feature) expect(hasFeature(plan, s.feature)).toBe(true);
    }
  });

  it('inviting the accountant is optional and never blocks "all set"', () => {
    const done = Object.fromEntries(SETUP_STEPS.pro.filter((s) => !s.optional).map((s) => [s.id, '2026-12-01T00:00:00Z']));
    const s = summarizeSetup('pro', done);
    expect(s).toMatchObject({ complete: true, done: 6, total: 6, next: 'invite_accountant' });
  });

  it('next is the first open required step', () => {
    expect(summarizeSetup('basic', { connect_bank: 'x' })).toMatchObject({ done: 1, total: 5, next: 'confirm_first_sorted', complete: false });
    expect(summarizeSetup('business', {})).toMatchObject({ done: 0, total: 6, next: 'connect_business_accounts' });
  });
});

describe('setup checklist: steps complete from real data', () => {
  it('nothing is done for a brand new business', () => {
    for (const plan of PLANS) expect(detectDone(plan, sig()).size).toBe(0);
  });

  it('a bank or an imported statement completes the connect step', () => {
    expect(detectDone('basic', sig({ has_bank: true })).has('connect_bank')).toBe(true);
    expect(detectDone('pro', sig({ has_import: true })).has('connect_bank')).toBe(true);
    expect(detectDone('business', sig({ has_bank: true })).has('connect_business_accounts')).toBe(true);
  });

  it(`the first ${FIRST_REVIEW_TARGET} reviewed (or all of them, when there are fewer)`, () => {
    expect(reviewedEnough(0, 0)).toBe(false);
    expect(reviewedEnough(9, 40)).toBe(false);
    expect(reviewedEnough(10, 40)).toBe(true);
    expect(reviewedEnough(4, 4)).toBe(true);
    expect(detectDone('basic', sig({ reviewed: 10, txn_count: 50 })).has('confirm_first_sorted')).toBe(true);
    expect(detectDone('pro', sig({ reviewed: 10, txn_count: 50 })).has('mark_business_personal')).toBe(true);
  });

  it('maps each event to its step, and only on plans that have the step', () => {
    const all = sig({
      budget: true, goal: true, reminders: true, autopilot_chosen: true, invoice_sent: true, invoice_any: true,
      trip_or_receipt: true, accountant: true, opening: true, hst: true,
    });
    expect([...detectDone('basic', all)].sort()).toEqual(['create_goal', 'payment_reminders', 'set_budget']);
    expect([...detectDone('pro', all)].sort()).toEqual(['autopilot_mode', 'first_invoice', 'invite_accountant', 'trip_or_receipt']);
    expect([...detectDone('business', all)].sort()).toEqual(['autopilot_mode', 'hst_setup', 'invite_accountant', 'invoice_or_bill', 'opening_balances']);
  });

  it('a draft invoice is not "sent"; a bill counts for Business', () => {
    expect(detectDone('pro', sig({ invoice_any: true })).has('first_invoice')).toBe(false);
    expect(detectDone('business', sig({ bill_any: true })).has('invoice_or_bill')).toBe(true);
  });

  it('visit steps are never inferred from data', () => {
    const everything = sig({ has_bank: true, reviewed: 99, txn_count: 99, budget: true, goal: true, reminders: true, autopilot_chosen: true, invoice_sent: true, invoice_any: true, bill_any: true, trip_or_receipt: true, accountant: true, opening: true, hst: true });
    expect(detectDone('pro', everything).has('tax_estimate')).toBe(false);
    expect(detectDone('business', everything).has('check_chart')).toBe(false);
  });

  it('steps stay ticked and keep the time they were first done', () => {
    const t1 = new Date('2026-12-01T10:00:00Z');
    const first = mergeDone({}, ['connect_bank'], t1);
    expect(first).toEqual({ steps: { connect_bank: t1.toISOString() }, changed: true });
    const again = mergeDone(first.steps, ['connect_bank'], new Date('2026-12-05T10:00:00Z'));
    expect(again).toEqual({ steps: { connect_bank: t1.toISOString() }, changed: false });
    // Disconnecting later does not untick it.
    expect(mergeDone(first.steps, [], new Date()).steps.connect_bank).toBe(t1.toISOString());
  });
});

describe('page tips', () => {
  it('up to 3 short tips on each first-visit page', () => {
    for (const p of TIP_PAGES) {
      expect(PAGE_TIPS[p].length).toBeGreaterThan(0);
      expect(PAGE_TIPS[p].length).toBeLessThanOrEqual(3);
    }
    expect(PAGE_TIPS.transactions.map((t) => t.title)).toEqual(['These were sorted for you', 'Tap a category to fix it', 'Auto-posted items can be undone']);
  });

  it('maps pages to tip sets', () => {
    expect(tipPageFor('/transactions')).toBe('transactions');
    expect(tipPageFor('/transactions/import')).toBeNull();
    expect(tipPageFor('/reports/income-statement')).toBe('reports');
    expect(tipPageFor('/reports/hst')).toBe('taxes');
    expect(tipPageFor('/freelancer/tax')).toBe('taxes');
    expect(tipPageFor('/invoices')).toBe('invoices');
    expect(tipPageFor('/rules')).toBe('autopilot');
    expect(tipPageFor('/dashboard')).toBeNull();
  });
});

describe('sample data isolation', () => {
  const today = new Date('2026-12-06T12:00:00Z');

  it('builds a balanced, plan-specific example business', () => {
    const names = new Set<string>();
    for (const plan of PLANS) {
      const s = buildSampleBusiness(plan, today);
      names.add(s.name);
      expect(s.balanceSheet.is_balanced).toBe(true);
      expect(Math.round((s.balanceSheet.total_assets - s.balanceSheet.total_liabilities - s.balanceSheet.total_equity) * 100)).toBe(0);
      expect(s.incomeStatement.net_income).toBeCloseTo(s.incomeStatement.total_revenue - s.incomeStatement.total_expenses, 2);
      expect(s.incomeStatement.revenue.reduce((a, l) => a + l.net_amount, 0)).toBeCloseTo(s.incomeStatement.total_revenue, 2);
      expect(s.incomeStatement.expenses.reduce((a, l) => a + l.net_amount, 0)).toBeCloseTo(s.incomeStatement.total_expenses, 2);
      expect(s.home.months).toHaveLength(6);
      expect(s.review.waiting).toBe([...s.review.suggestions, ...s.review.unknown].reduce((a, g) => a + g.count, 0));
    }
    expect(names.size).toBe(3);
    expect(buildSampleBusiness('basic', today).home.ledger).toBe(false);
  });

  it('is deterministic (same numbers on every load)', () => {
    expect(buildSampleBusiness('pro', today)).toEqual(buildSampleBusiness('pro', today));
  });

  it('every sample id is marked, so write paths can refuse it', () => {
    const s = buildSampleBusiness('business', today);
    const ids = [
      ...s.review.suggestions.flatMap((g) => g.ids), ...s.review.unknown.flatMap((g) => g.ids), ...s.review.auto_posted.map((p) => p.id),
      ...s.incomeStatement.revenue.map((l) => l.account_id), ...s.balanceSheet.assets.map((l) => l.account_id),
    ];
    expect(ids.length).toBeGreaterThan(10);
    for (const id of ids) expect(isSampleId(id)).toBe(true);
    expect(isSampleId('3f0c1b7e-0000-4000-8000-000000000000')).toBe(false);
    expect(SAMPLE_ID_PREFIX).toBe('sample-');
  });

  it('real data always wins: sample shows only before a bank or transactions', () => {
    expect(effectiveSampleMode(true, false)).toEqual({ active: true, available: true, autoClear: false });
    expect(effectiveSampleMode(true, true)).toEqual({ active: false, available: false, autoClear: true });
    expect(effectiveSampleMode(false, true)).toEqual({ active: false, available: false, autoClear: false });
    expect(hasRealData(sig({ has_bank: true }))).toBe(true);
    expect(hasRealData(sig({ has_txns: true }))).toBe(true);
    expect(hasRealData(sig({ has_import: true }))).toBe(true);
    expect(hasRealData(sig())).toBe(false);
  });

  /** A service over in-memory fakes: nothing sample is ever written anywhere but the switch. */
  function fakeService(opts: { signals?: Partial<SetupSignals>; sample?: boolean; plan?: string; status?: string }) {
    const row: any = { business_id: 'b1', plan: null, steps: {}, hidden_at: null, completed_at: null, finished_at: null, sample_mode: !!opts.sample };
    const updates: any[] = [];
    const queries: string[] = [];
    const emitted: string[] = [];
    const repo = {
      findOne: async () => row,
      update: async (_w: unknown, patch: any) => { updates.push(patch); Object.assign(row, patch); },
      createQueryBuilder: () => ({ insert: () => ({ into: () => ({ values: () => ({ orIgnore: () => ({ execute: async () => undefined }) }) }) }) }),
    };
    const ds = {
      query: async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM subscriptions')) return [{ plan: opts.plan ?? 'pro', status: opts.status ?? 'active', customer_email: 'a@b.c' }];
        if (sql.includes('has_bank')) return [{ ...EMPTY_SIGNALS, ...(opts.signals ?? {}) }];
        if (sql.includes('RETURNING')) return [{ business_id: 'b1' }];
        return [];
      },
    };
    const svc = new OnboardingService(repo as any, {} as any, ds as any, { emit: (t: string) => emitted.push(t) } as any);
    return { svc, row, updates, queries, emitted };
  }

  it('sample data shows while on and there is no real data', async () => {
    const { svc } = fakeService({ sample: true });
    const p = await svc.progress('b1');
    expect(p?.sample).toEqual({ active: true, available: true });
    const data = await svc.sampleData('b1');
    expect(data?.plan).toBe('pro');
    expect(data?.balanceSheet.is_balanced).toBe(true);
  });

  it('auto-clears as soon as a real bank is connected or transactions are imported', async () => {
    for (const signals of [{ has_bank: true }, { has_txns: true }, { has_import: true }]) {
      const { svc, row, updates } = fakeService({ sample: true, signals });
      expect(await svc.sampleData('b1')).toBeNull();
      expect(row.sample_mode).toBe(false);
      expect(updates.some((u) => u.sample_mode === false && u.sample_cleared_at instanceof Date)).toBe(true);
    }
  });

  it('cannot be switched on once real data exists', async () => {
    const { svc } = fakeService({ signals: { has_bank: true } });
    await expect(svc.setSample('b1', true)).rejects.toThrow(/real numbers are already here/);
  });

  it('turning it on or off only flips the switch; no sample rows are written', async () => {
    const { svc, updates, queries } = fakeService({});
    await svc.setSample('b1', true);
    await svc.setSample('b1', false);
    const writes = queries.filter((q) => /\b(INSERT|UPDATE|DELETE)\b/i.test(q));
    expect(writes).toEqual([]);
    for (const u of updates) expect(Object.keys(u).every((k) => ['sample_mode', 'sample_started_at', 'sample_cleared_at', 'plan', 'steps'].includes(k))).toBe(true);
  });

  it('is off (null) when sample mode was never turned on', async () => {
    const { svc } = fakeService({});
    expect(await svc.sampleData('b1')).toBeNull();
  });

  it('no checklist without a live plan', async () => {
    const { svc } = fakeService({ status: 'incomplete' });
    expect(await svc.progress('b1')).toBeNull();
  });

  it('fires setup.completed once when the last required step is done', async () => {
    const { svc, row, emitted } = fakeService({ plan: 'basic', signals: { has_bank: true, reviewed: 10, txn_count: 10, budget: true, goal: true, reminders: true } });
    const p = await svc.progress('b1');
    expect(p).toMatchObject({ complete: true, done: 5, total: 5 });
    expect(emitted).toEqual(['setup.completed']);
    row.completed_at = new Date();
    await svc.progress('b1');
    expect(emitted).toEqual(['setup.completed']);
  });
});

describe('Ask Tempo setup context', () => {
  it('knows the next step and links to the exact screen', () => {
    const p = {
      plan: 'pro' as const, ...summarizeSetup('pro', { connect_bank: 'x' }), hidden: false, finished: false, sample: { active: false, available: false },
    };
    const ctx = buildSetupContext(p);
    expect(ctx).toContain('1 of 6 done');
    expect(ctx).toContain('"What should I do next?" -> Mark business or personal');
    expect(ctx).toContain('[Create invoice](/invoices?setup=first_invoice)');
    expect(ctx).toContain('[done] Connect your bank');
  });

  it('only offers screens the plan has', () => {
    const ctx = buildSetupContext({ plan: 'basic', ...summarizeSetup('basic', {}), hidden: false, finished: false, sample: { active: false, available: true } });
    expect(ctx).not.toContain('/invoices');
    expect(ctx).toContain('/personal/budget');
  });
});

describe('admin activation numbers', () => {
  const now = new Date('2026-12-06T00:00:00Z');
  const daysAgo = (d: number, h = 0) => new Date(now.getTime() - d * 86_400_000 + h * 3_600_000).toISOString();

  it('rate counts activation within 7 days among businesses at least 7 days old', () => {
    const r = summarizeActivation([
      { business_id: '1', plan: 'basic', created_at: daysAgo(20), activated_at: daysAgo(19), steps: { connect_bank: 'x', set_budget: 'x' } },
      { business_id: '2', plan: 'pro', created_at: daysAgo(20), activated_at: daysAgo(5), steps: { connect_bank: 'x' } }, // too late
      { business_id: '3', plan: 'business', created_at: daysAgo(10), activated_at: null, steps: null },
      { business_id: '4', plan: 'pro', created_at: daysAgo(2), activated_at: daysAgo(2, 6), steps: {} }, // too new for the rate
    ], now);
    expect(r).toMatchObject({ eligible: 3, activated_within_window: 1, rate: 33.3 });
    expect(r.median_hours).toBe(24); // 24h, 360h, 6h -> median 24
    expect(r.by_plan.find((p) => p.plan === 'pro')).toMatchObject({ eligible: 1, activated: 0, rate: 0 });
    const pro = r.funnel.find((f) => f.plan === 'pro')!;
    expect(pro.businesses).toBe(2);
    expect(pro.steps[0]).toMatchObject({ id: 'connect_bank', done: 1, pct: 50 });
  });

  it('median', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});
