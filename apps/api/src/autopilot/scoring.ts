/**
 * Phase 40.8 — Autopilot confidence score and safety rails.
 *
 * Every signal (rules, merchant memory, transfer match, recurrence, bank
 * category, vendor library, AI) proposes a choice with a base strength.
 * combineSignals() turns them into one 0–100 score; decideAction() applies
 * the safety rails that decide whether Autopilot posts, suggests or asks.
 *
 * Pure functions — no I/O, fully unit tested.
 */

export type SignalSource =
  | 'rule'
  | 'transfer'
  | 'invoice'
  | 'memory'
  | 'recurrence'
  | 'bank_category'
  | 'vendor'
  | 'ai';

export interface Choice {
  kind: 'category' | 'personal' | 'split' | 'transfer' | 'invoice' | 'ignore';
  account_id?: string | null;
  tax_code_id?: string | null;
  is_personal?: boolean | null;
  personal_category_id?: string | null;
  business_pct?: number | null;
  transfer_raw_id?: string | null;
  transfer_account_id?: string | null;
  invoice_id?: string | null;
  rule_id?: string | null;
  /** Multi-account split template from a rule (percentages add to 100). */
  split?: { account_id: string; pct: number; tax_code_id?: string | null }[] | null;
}

export interface Signal {
  source: SignalSource;
  base: number;
  choice: Choice;
  detail: string;
}

export interface Combined {
  score: number;
  winner: Signal | null;
  /** Sources that back the winning choice. */
  sources: SignalSource[];
  /** True when the only thing backing the winner is AI. */
  aiOnly: boolean;
  /** A strong signal disagreed with the winner. */
  conflict: boolean;
}

export const BASE_SCORE = {
  rule: 97,
  transfer: 96,
  invoice: 88,
  recurrence: 78,
  vendor: 72,
  bank_category: 65,
  ai: { high: 75, medium: 60, low: 40 },
} as const;

/** AI alone never gets past this, so it can never auto-post. */
export const AI_CAP = 75;
export const AGREEMENT_BONUS = 3;
export const CONFLICT_PENALTY = 10;

/**
 * Strength of a merchant-memory signal.
 * 2+ confirmations and no corrections is strong (92+). A correction weakens
 * it a lot; a merchant seen once is a suggestion, not an automatic post.
 */
export function memoryStrength(confirmations: number, corrections: number): number {
  if (confirmations <= 0) return 0;
  if (corrections > 0) {
    const ratio = corrections / (confirmations + corrections);
    return Math.max(45, Math.round(80 - ratio * 60));
  }
  if (confirmations === 1) return 82;
  return Math.min(95, 90 + confirmations);
}

/** Key that identifies "the same answer" across signals. */
export function choiceKey(c: Choice): string {
  switch (c.kind) {
    case 'transfer': return `transfer:${c.transfer_raw_id ?? c.transfer_account_id ?? ''}`;
    case 'invoice': return `invoice:${c.invoice_id ?? ''}`;
    case 'ignore': return 'ignore';
    case 'personal': return `personal:${c.personal_category_id ?? ''}`;
    case 'split': return `split:${c.account_id ?? ''}:${c.business_pct ?? ''}:${(c.split ?? []).map((l) => `${l.account_id}=${l.pct}`).join(',')}`;
    default: return `category:${c.account_id ?? ''}`;
  }
}

export function combineSignals(signals: Signal[]): Combined {
  const usable = signals.filter((s) => s.base > 0);
  if (usable.length === 0) {
    return { score: 0, winner: null, sources: [], aiOnly: false, conflict: false };
  }

  const groups = new Map<string, Signal[]>();
  for (const s of usable) {
    const k = choiceKey(s.choice);
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }

  let bestKey = '';
  let bestTop = -1;
  for (const [k, list] of groups) {
    const top = Math.max(...list.map((s) => s.base));
    const supporters = new Set(list.map((s) => s.source)).size;
    // Ties go to the choice more signals agree on.
    if (top > bestTop || (top === bestTop && supporters > new Set((groups.get(bestKey) ?? []).map((s) => s.source)).size)) {
      bestTop = top;
      bestKey = k;
    }
  }

  const winners = [...(groups.get(bestKey) ?? [])].sort((a, b) => b.base - a.base);
  const winner = winners[0];
  const sources = [...new Set(winners.map((s) => s.source))];
  const aiOnly = sources.length === 1 && sources[0] === 'ai';

  let score = winner.base + AGREEMENT_BONUS * (sources.length - 1);

  let conflict = false;
  for (const [k, list] of groups) {
    if (k === bestKey) continue;
    if (list.some((s) => s.base >= 70)) conflict = true;
  }
  if (conflict) score -= CONFLICT_PENALTY;

  if (aiOnly) score = Math.min(score, AI_CAP);
  score = Math.max(0, Math.min(99, Math.round(score)));

  return { score, winner, sources, aiOnly, conflict };
}

// ── Safety rails ────────────────────────────────────────────────────────────

export type AutopilotMode = 'off' | 'suggest' | 'auto';

export const AUTO_POST_MIN_SCORE = 90;
export const SUGGEST_MIN_SCORE = 60;
export const AUTO_POST_MAX_AMOUNT = 2500;
export const LEARNING_CONFIRMATIONS = 50;
export const MAX_CORRECTION_RATE = 0.05;

export interface DecideInput {
  mode: AutopilotMode;
  combined: Combined;
  amountAbs: number;
  /** Merchant memory for this merchant (0/0 when never seen). */
  merchantConfirmations: number;
  merchantCorrections: number;
  /** Date falls in a locked fiscal year or locked HST period. */
  locked: boolean;
  /** The bank/card ledger account for this transaction is known. */
  sourceAccountKnown: boolean;
  /** Confirmations recorded for the whole business so far. */
  businessConfirmations: number;
  /** Corrections / (confirmations + corrections) over the recent window. */
  correctionRate: number;
}

export type AutopilotAction = 'auto_post' | 'suggest' | 'review';

export interface Decision {
  action: AutopilotAction;
  /** Plain-language reasons it was not posted automatically. */
  held: string[];
}

/** Can this winning signal ever auto-post? */
function trustedSource(input: DecideInput): boolean {
  const w = input.combined.winner;
  if (!w) return false;
  if (w.source === 'rule' || w.source === 'transfer') return true;
  if (w.source === 'memory') return input.merchantConfirmations >= 2 && input.merchantCorrections === 0;
  return false;
}

export function decideAction(input: DecideInput): Decision {
  const { combined } = input;
  if (input.mode === 'off' || !combined.winner) return { action: 'review', held: [] };
  if (combined.score < SUGGEST_MIN_SCORE) return { action: 'review', held: [] };

  const held: string[] = [];
  if (input.mode === 'suggest') held.push('Autopilot is set to suggest only');
  if (combined.score < AUTO_POST_MIN_SCORE) held.push('Not sure enough yet');
  if (combined.aiOnly) held.push('Only the AI guessed this');
  if (input.merchantConfirmations === 0 && combined.winner.source !== 'rule' && combined.winner.source !== 'transfer') {
    held.push('First time we have seen this merchant');
  }
  if (!trustedSource(input)) held.push('Needs your rule or 2 confirmations first');
  if (combined.winner.choice.kind === 'invoice') held.push('Invoice payments are always confirmed by you');
  if (input.amountAbs > AUTO_POST_MAX_AMOUNT) held.push(`Over $${AUTO_POST_MAX_AMOUNT.toLocaleString('en-CA')}`);
  if (input.locked) held.push('Date is in a locked period');
  if (!input.sourceAccountKnown) held.push('Bank account is not linked to a ledger account');
  if (input.businessConfirmations < LEARNING_CONFIRMATIONS) {
    held.push(`Still learning (${input.businessConfirmations} of ${LEARNING_CONFIRMATIONS} confirmations)`);
  }
  if (input.correctionRate > MAX_CORRECTION_RATE) held.push('Too many recent corrections');

  return { action: held.length === 0 ? 'auto_post' : 'suggest', held: [...new Set(held)] };
}

/** Should the business drop to Suggest because of corrections? */
export function shouldPause(confirmations: number, corrections: number, minSample = 20): boolean {
  const total = confirmations + corrections;
  if (total < minSample) return false;
  return corrections / total > MAX_CORRECTION_RATE;
}

/** Auto-create a rule once the same choice is made this many times in a row. */
export const AUTO_RULE_STREAK = 3;
