/**
 * Phase 40.8 — one rules engine.
 *
 * Replaces the three older engines (Phase 12 classification rules, Phase 34
 * smart-match matchers, personal rules). A rule is a set of conditions that
 * must all hold, and one set of actions.
 *
 * Pure — no I/O.
 */

export interface RuleConditions {
  /** Cleaned merchant key, exact match (see merchant.ts). */
  merchant?: string | null;
  /** Description contains this text (case-insensitive). */
  keyword?: string | null;
  /** Description equals this text (case-insensitive) — carried over from old "vendor" rules. */
  description_equals?: string | null;
  /** Absolute amount bounds, inclusive. */
  amount_min?: number | null;
  amount_max?: number | null;
  /** Money in or money out. */
  direction?: 'in' | 'out' | null;
  /** The bank or card ledger account the transaction came from. */
  account_id?: string | null;
  /** Plaid account id — carried over from old "account" rules. */
  plaid_account_id?: string | null;
  /** Day of month window, inclusive (1–31). */
  day_min?: number | null;
  day_max?: number | null;
}

export interface SplitLine {
  account_id: string;
  pct: number;
  tax_code_id?: string | null;
}

export interface RuleActions {
  account_id?: string | null;
  tax_code_id?: string | null;
  is_personal?: boolean | null;
  personal_category_id?: string | null;
  /** Business-use %, 1–99. The rest goes to Owner Draw. */
  business_pct?: number | null;
  split?: SplitLine[] | null;
  /** Treat as a transfer to this ledger account. */
  transfer_account_id?: string | null;
  ignore?: boolean | null;
}

export interface RuleLike {
  id: string;
  priority: number;
  is_active: boolean;
  conditions: RuleConditions;
  actions: RuleActions;
}

export interface RuleTx {
  merchantKey: string;
  description: string;
  amount: number;
  date: Date | string;
  sourceAccountId: string | null;
  plaidAccountId: string | null;
}

function dayOfMonth(d: Date | string): number {
  if (typeof d === 'string') return Number(d.slice(8, 10));
  return d.getUTCDate();
}

const present = (v: unknown) => v !== undefined && v !== null && v !== '';

export function conditionCount(c: RuleConditions): number {
  return Object.values(c ?? {}).filter(present).length;
}

export function ruleMatches(rule: RuleLike, tx: RuleTx): boolean {
  if (!rule.is_active) return false;
  const c = rule.conditions ?? {};
  if (conditionCount(c) === 0) return false;

  const desc = (tx.description ?? '').toLowerCase().trim();
  const abs = Math.abs(Number(tx.amount));

  if (present(c.merchant) && tx.merchantKey !== String(c.merchant).toLowerCase().trim()) return false;
  if (present(c.keyword) && !desc.includes(String(c.keyword).toLowerCase().trim())) return false;
  if (present(c.description_equals) && desc !== String(c.description_equals).toLowerCase().trim()) return false;
  if (present(c.amount_min) && abs < Number(c.amount_min)) return false;
  if (present(c.amount_max) && abs > Number(c.amount_max)) return false;
  if (c.direction === 'in' && !(Number(tx.amount) > 0)) return false;
  if (c.direction === 'out' && !(Number(tx.amount) < 0)) return false;
  if (present(c.account_id) && tx.sourceAccountId !== c.account_id) return false;
  if (present(c.plaid_account_id) && tx.plaidAccountId !== c.plaid_account_id) return false;
  if (present(c.day_min) || present(c.day_max)) {
    const d = dayOfMonth(tx.date);
    if (present(c.day_min) && d < Number(c.day_min)) return false;
    if (present(c.day_max) && d > Number(c.day_max)) return false;
  }
  return true;
}

/** Lower priority number first; then the more specific rule. */
export function sortRules<T extends RuleLike>(rules: T[]): T[] {
  return [...rules].sort(
    (a, b) => a.priority - b.priority || conditionCount(b.conditions) - conditionCount(a.conditions),
  );
}

export function firstMatchingRule<T extends RuleLike>(rules: T[], tx: RuleTx): T | null {
  for (const r of sortRules(rules)) if (ruleMatches(r, tx)) return r;
  return null;
}

/** Check a rule before saving. Returns a message, or null when fine. */
export function validateRule(conditions: RuleConditions, actions: RuleActions): string | null {
  if (conditionCount(conditions) === 0) return 'Add at least one condition';
  if (present(conditions.amount_min) && present(conditions.amount_max) && Number(conditions.amount_min) > Number(conditions.amount_max)) {
    return 'The smallest amount is bigger than the largest';
  }
  for (const k of ['day_min', 'day_max'] as const) {
    if (present(conditions[k]) && (Number(conditions[k]) < 1 || Number(conditions[k]) > 31)) return 'Day must be 1 to 31';
  }
  const a = actions ?? {};
  const kinds = [
    present(a.account_id) || present(a.business_pct),
    a.is_personal === true || present(a.personal_category_id),
    Array.isArray(a.split) && a.split.length > 0,
    present(a.transfer_account_id),
    a.ignore === true,
  ].filter(Boolean).length;
  if (kinds === 0) return 'Choose what the rule should do';
  if (present(a.business_pct) && (Number(a.business_pct) < 1 || Number(a.business_pct) > 99)) {
    return 'Business use must be 1 to 99%';
  }
  if (present(a.business_pct) && !present(a.account_id)) return 'Choose the business account for the business share';
  if (Array.isArray(a.split) && a.split.length > 0) {
    const total = a.split.reduce((s, l) => s + Number(l.pct), 0);
    if (Math.abs(total - 100) > 0.01) return 'Split must add up to 100%';
    if (a.split.some((l) => !l.account_id)) return 'Every split line needs an account';
  }
  return null;
}

/** Short plain-language summary of a rule, for lists and the weekly summary. */
export function describeRule(c: RuleConditions, accountName: (id: string) => string): string {
  const parts: string[] = [];
  if (present(c.merchant)) parts.push(`merchant is "${c.merchant}"`);
  if (present(c.keyword)) parts.push(`description contains "${c.keyword}"`);
  if (present(c.description_equals)) parts.push(`description is "${c.description_equals}"`);
  if (present(c.amount_min) && present(c.amount_max)) parts.push(`amount $${c.amount_min}–$${c.amount_max}`);
  else if (present(c.amount_min)) parts.push(`amount at least $${c.amount_min}`);
  else if (present(c.amount_max)) parts.push(`amount up to $${c.amount_max}`);
  if (c.direction) parts.push(c.direction === 'in' ? 'money in' : 'money out');
  if (present(c.account_id)) parts.push(`from ${accountName(String(c.account_id))}`);
  if (present(c.plaid_account_id)) parts.push('from a linked bank account');
  if (present(c.day_min) || present(c.day_max)) parts.push(`day ${c.day_min ?? 1}–${c.day_max ?? 31} of the month`);
  return parts.join(', ');
}
