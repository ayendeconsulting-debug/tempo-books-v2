import { PLANS, setupStepsFor, type Plan } from '@tempo/core';

export const ACTIVATION_WINDOW_DAYS = 7;
const DAY = 86_400_000;

export interface ActivationRow {
  business_id: string;
  plan: Plan;
  created_at: Date | string;
  activated_at: Date | string | null;
  steps: Record<string, string> | null;
}

export interface ActivationReport {
  window_days: number;
  /** Businesses at least 7 days old (the rate's denominator). */
  eligible: number;
  activated_within_window: number;
  /** Percent, one decimal; null when nobody is eligible yet. */
  rate: number | null;
  /** Median hours from sign-up to activation, among everyone who activated. */
  median_hours: number | null;
  by_plan: { plan: Plan; eligible: number; activated: number; rate: number | null; definition: string }[];
  /** Checklist drop-off: how many businesses finished each step, in order. */
  funnel: { plan: Plan; businesses: number; steps: { id: string; title: string; optional: boolean; done: number; pct: number }[] }[];
}

export const ACTIVATION_DEFINITION: Record<Plan, string> = {
  basic: 'Set a budget',
  pro: 'First transactions posted',
  business: 'First transactions posted',
};

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** Pure summary used by the admin Overview (unit tested). */
export function summarizeActivation(rows: ActivationRow[], now: Date): ActivationReport {
  const t = (d: Date | string | null) => (d ? new Date(d).getTime() : null);
  const eligible = rows.filter((r) => now.getTime() - t(r.created_at)! >= ACTIVATION_WINDOW_DAYS * DAY);
  const within = (r: ActivationRow) => {
    const a = t(r.activated_at);
    return a !== null && a - t(r.created_at)! <= ACTIVATION_WINDOW_DAYS * DAY;
  };
  const hours = rows
    .filter((r) => r.activated_at)
    .map((r) => Math.max(0, (t(r.activated_at)! - t(r.created_at)!) / 3_600_000));
  const med = median(hours);

  return {
    window_days: ACTIVATION_WINDOW_DAYS,
    eligible: eligible.length,
    activated_within_window: eligible.filter(within).length,
    rate: pct(eligible.filter(within).length, eligible.length),
    median_hours: med === null ? null : Math.round(med * 10) / 10,
    by_plan: PLANS.map((plan) => {
      const e = eligible.filter((r) => r.plan === plan);
      const a = e.filter(within).length;
      return { plan, eligible: e.length, activated: a, rate: pct(a, e.length), definition: ACTIVATION_DEFINITION[plan] };
    }),
    funnel: PLANS.map((plan) => {
      const mine = rows.filter((r) => r.plan === plan);
      return {
        plan,
        businesses: mine.length,
        steps: setupStepsFor(plan).map((s) => {
          const done = mine.filter((r) => !!r.steps?.[s.id]).length;
          return { id: s.id, title: s.title, optional: !!s.optional, done, pct: pct(done, mine.length) ?? 0 };
        }),
      };
    }),
  };
}
