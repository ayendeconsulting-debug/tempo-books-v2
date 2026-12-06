/**
 * Tempo Books plans and entitlements: the single source of truth.
 *
 * Used by the API (PlanGuard, AI caps, team caps, business mode) and by the
 * web app (menus, page access, upgrade prompts). Change a plan here and both
 * sides follow.
 */

export const PLANS = ['basic', 'pro', 'business'] as const;
export type Plan = (typeof PLANS)[number];

export type BillingCycle = 'monthly' | 'annual';

/** Business mode is set by the plan; there is no manual mode switch. */
export type BusinessMode = 'personal' | 'freelancer' | 'business';

export const PLAN_MODE: Record<Plan, BusinessMode> = {
  basic: 'personal',
  pro: 'freelancer',
  business: 'business',
};

export const PLAN_LABEL: Record<Plan, string> = {
  basic: 'Basic',
  pro: 'Pro',
  business: 'Business',
};

/** Prices in whole CAD dollars. Annual = two months free. */
export const PLAN_PRICE_CAD: Record<Plan, Record<BillingCycle, number>> = {
  basic: { monthly: 9, annual: 90 },
  pro: { monthly: 29, annual: 290 },
  business: { monthly: 49, annual: 490 },
};

/** Order used to tell an upgrade from a downgrade. */
export const PLAN_RANK: Record<Plan, number> = { basic: 0, pro: 1, business: 2 };

export const FEATURES = [
  // Everyday money
  'bank_sync',          // Plaid bank connections and statement import
  'auto_categories',    // automatic categorisation (Autopilot)
  'budgets',            // budget categories
  'goals',              // savings goals
  'net_worth',          // net worth tracking
  'upcoming_payments',  // upcoming payment reminders, recurring detection (personal)
  // Self-employed
  'business_split',     // personal/business split and business-use %
  'mileage',            // mileage log and vehicles
  't2125',              // T2125 tax estimate
  // Books
  'ledger',             // chart of accounts editing, manual journal entries
  'reports',            // income statement, balance sheet, trial balance, general ledger
  'invoices',
  'receipts',           // receipt capture and receipt export
  'hst',                // HST/GST periods, report and tax codes
  'cca',                // CCA schedule
  'year_end',           // year-end package
  // Business only
  'bills',              // AR/AP and bill payments
  'payroll',
  'recurring_entries',  // recurring journal entries
  'fiscal_lock',        // fiscal year lock
  'audit_log',
] as const;
export type Feature = (typeof FEATURES)[number];

export const FEATURE_LABEL: Record<Feature, string> = {
  bank_sync: 'Bank sync and import',
  auto_categories: 'Automatic categories',
  budgets: 'Budgets',
  goals: 'Savings goals',
  net_worth: 'Net worth',
  upcoming_payments: 'Upcoming payments',
  business_split: 'Personal and business split',
  mileage: 'Mileage and vehicles',
  t2125: 'T2125 estimate',
  ledger: 'Ledger and journal entries',
  reports: 'Financial reports',
  invoices: 'Invoices',
  receipts: 'Receipts',
  hst: 'HST/GST',
  cca: 'CCA schedule',
  year_end: 'Year-end package',
  bills: 'Bills and payments',
  payroll: 'Payroll',
  recurring_entries: 'Recurring entries',
  fiscal_lock: 'Fiscal year lock',
  audit_log: 'Audit log',
};

const BASIC: Feature[] = [
  'bank_sync', 'auto_categories', 'budgets', 'goals', 'net_worth', 'upcoming_payments',
];

const PRO: Feature[] = [
  ...BASIC,
  'business_split', 'mileage', 't2125',
  'ledger', 'reports', 'invoices', 'receipts', 'hst', 'cca', 'year_end',
];

const BUSINESS: Feature[] = [
  'bank_sync', 'auto_categories',
  'ledger', 'reports', 'invoices', 'receipts', 'hst', 'cca', 'year_end',
  'bills', 'payroll', 'recurring_entries', 'fiscal_lock', 'audit_log',
];

export const PLAN_FEATURES: Record<Plan, ReadonlySet<Feature>> = {
  basic: new Set(BASIC),
  pro: new Set(PRO),
  business: new Set(BUSINESS),
};

export interface PlanLimits {
  /** AI calls a calendar month. */
  aiCallsPerMonth: number;
  /** Accountants the owner may invite (people, not firms). */
  accountants: number;
  /** Read-only viewers the owner may invite. */
  viewers: number;
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  basic: { aiCallsPerMonth: 100, accountants: 0, viewers: 0 },
  pro: { aiCallsPerMonth: 1000, accountants: 1, viewers: 0 },
  business: { aiCallsPerMonth: 3000, accountants: 1, viewers: 3 },
};

export function isPlan(value: unknown): value is Plan {
  return typeof value === 'string' && (PLANS as readonly string[]).includes(value);
}

export function hasFeature(plan: Plan | null | undefined, feature: Feature): boolean {
  if (!plan || !isPlan(plan)) return false;
  return PLAN_FEATURES[plan].has(feature);
}

/** Cheapest plan that includes the feature (for upgrade prompts). */
export function lowestPlanWith(feature: Feature): Plan | null {
  return PLANS.find((p) => PLAN_FEATURES[p].has(feature)) ?? null;
}

/** Plans that include the feature, cheapest first. */
export function plansWith(feature: Feature): Plan[] {
  return PLANS.filter((p) => PLAN_FEATURES[p].has(feature));
}

/** Plain-English reason shown when a plan lacks a feature. */
export function featureDeniedMessage(plan: Plan | null | undefined, feature: Feature): string {
  const label = FEATURE_LABEL[feature];
  const names = plansWith(feature).map((p) => PLAN_LABEL[p]);
  const on = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  const current = plan && isPlan(plan) ? `Your ${PLAN_LABEL[plan]} plan doesn't include ${label}.` : `${label} needs a paid plan.`;
  return `${current} It's included on ${on}.`;
}

export function isUpgrade(from: Plan, to: Plan): boolean {
  return PLAN_RANK[to] > PLAN_RANK[from];
}
