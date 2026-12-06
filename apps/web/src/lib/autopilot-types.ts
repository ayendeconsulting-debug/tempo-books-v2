/** Phase 40.8 — Autopilot shapes shared by the web screens. */

export type AutopilotMode = 'off' | 'suggest' | 'auto';

export type ChoiceKind = 'category' | 'personal' | 'split' | 'transfer' | 'invoice' | 'ignore';

export interface Choice {
  kind: ChoiceKind;
  account_id?: string | null;
  tax_code_id?: string | null;
  is_personal?: boolean | null;
  personal_category_id?: string | null;
  business_pct?: number | null;
  transfer_raw_id?: string | null;
  transfer_account_id?: string | null;
  invoice_id?: string | null;
  rule_id?: string | null;
}

export interface AutopilotSettings {
  mode: AutopilotMode;
  paused_reason: string | null;
  paused_at: string | null;
}

export interface ReviewGroup {
  merchant_key: string;
  merchant: string;
  count: number;
  total: number;
  score: number;
  choice: Choice | null;
  choice_label: string | null;
  held: string[];
  reason: string | null;
  ids: string[];
  latest: { id: string; date: string; description: string; amount: number };
}

export interface AutoPostedItem {
  id: string;
  date: string;
  description: string;
  merchant: string;
  amount: number;
  score: number | null;
  choice_label: string | null;
  can_undo: boolean;
}

export interface AutopilotReview {
  settings: AutopilotSettings;
  suggestions: ReviewGroup[];
  unknown: ReviewGroup[];
  auto_posted: AutoPostedItem[];
  waiting: number;
}

export interface AutopilotStats {
  settings: AutopilotSettings;
  automation_pct: number | null;
  correction_pct: number | null;
  auto_posted_30d: number;
  confirmed_30d: number;
  corrected_30d: number;
  waiting: number;
  learning: { confirmations: number; needed: number; done: boolean };
  rules: number;
  merchants_known: number;
}

export interface AutopilotSummary {
  since: string;
  auto_posted: number;
  confirmed: number;
  corrected: number;
  waiting: number;
  automation_pct: number | null;
  top_merchants: { merchant: string; count: number; total: number }[];
  new_rules: { id: string; name: string; when: string; then: string }[];
}

export interface ConfirmResult {
  ok: true;
  journal_entry_id: string | null;
  ask_always: { merchant_key: string; merchant: string; choice: Choice } | null;
  similar_count: number;
  rule_created: { id: string; name: string } | null;
}

export interface RuleConditions {
  merchant?: string | null;
  keyword?: string | null;
  description_equals?: string | null;
  amount_min?: number | null;
  amount_max?: number | null;
  direction?: 'in' | 'out' | null;
  account_id?: string | null;
  plaid_account_id?: string | null;
  day_min?: number | null;
  day_max?: number | null;
}

export interface RuleActions {
  account_id?: string | null;
  tax_code_id?: string | null;
  is_personal?: boolean | null;
  personal_category_id?: string | null;
  business_pct?: number | null;
  split?: { account_id: string; pct: number; tax_code_id?: string | null }[] | null;
  transfer_account_id?: string | null;
  ignore?: boolean | null;
}

export interface AutopilotRule {
  id: string;
  name: string;
  conditions: RuleConditions;
  actions: RuleActions;
  priority: number;
  source: 'manual' | 'auto' | 'migrated';
  is_active: boolean;
  match_count: number;
  last_matched_at: string | null;
  when_text: string;
  then_text: string;
}

export interface BankLink {
  id: string;
  name: string;
  mask: string | null;
  type: string | null;
  subtype: string | null;
  ledger_account_id: string | null;
  ledger_account_name: string | null;
}

export const MODE_LABEL: Record<AutopilotMode, string> = {
  off: 'Off',
  suggest: 'Suggest only',
  auto: 'Auto-post',
};

export function money(n: number): string {
  return n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });
}
