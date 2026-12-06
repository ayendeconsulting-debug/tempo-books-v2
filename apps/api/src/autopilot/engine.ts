/**
 * Phase 40.8 — the Autopilot engine, as pure functions.
 *
 * gatherSignals() asks every source what it thinks a transaction is;
 * scoring.ts turns those into one score and a decision; applyLearning()
 * updates merchant memory after a person confirms or corrects.
 * The service does the I/O around these; the replay test drives them
 * directly over a sample year.
 */
import { BASE_SCORE, Choice, Signal, choiceKey, memoryStrength } from './scoring';
import { RuleLike, firstMatchingRule } from './rules-engine';
import { TransferPair, OpenInvoice, matchInvoice } from './transfer-match';
import { accountForHint, categoryForHint, hintIsPersonal, knownHint } from './category-hints';
import type { MemoryChoiceKind } from '../entities/merchant-memory.entity';

export interface EngineTx {
  id: string;
  description: string;
  amount: number;
  date: Date | string;
  merchantKey: string;
  sourceAccountId: string | null;
  plaidAccountId: string | null;
  plaidCategory: string | null;
}

export interface MemoryLite {
  merchant_key: string;
  display_name: string;
  choice_kind: MemoryChoiceKind;
  account_id: string | null;
  tax_code_id: string | null;
  is_personal: boolean | null;
  personal_category_id: string | null;
  business_use_pct: number | null;
  confirmations: number;
  corrections: number;
  same_choice_streak: number;
  always_asked: boolean;
  last_choice_at: Date | null;
}

export interface VendorLite {
  pattern: string;
  display: string;
  hint: string;
  isPersonal: boolean;
  confidence: string;
}

export interface EngineAccount {
  id: string;
  name: string;
  type: string;
  subtype: string | null;
}

export interface EngineCtx {
  /** Plan has the ledger (Pro, Business). Basic sorts personal spending only. */
  ledger: boolean;
  accounts: EngineAccount[];
  categories: { id: string; name: string }[];
  ownerDrawId: string | null;
  rules: RuleLike[];
  memory: Map<string, MemoryLite>;
  vendors: VendorLite[];
  /** Transfer pairs keyed by each leg's id. */
  transfers: Map<string, TransferPair>;
  invoices: OpenInvoice[];
  now: Date;
}

export interface AiAnswerLite {
  account_id: string | null;
  personal_category_id: string | null;
  is_personal: boolean | null;
  confidence: 'high' | 'medium' | 'low';
  reasoning: string;
}

const RECURRENCE_DAYS = 35;

function normalise(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Turn a personal-spending answer into a choice that fits the plan. */
function personalChoice(ctx: EngineCtx, categoryId: string | null): Choice | null {
  if (categoryId) return { kind: 'personal', is_personal: true, personal_category_id: categoryId };
  if (ctx.ledger && ctx.ownerDrawId) return { kind: 'category', account_id: ctx.ownerDrawId, is_personal: true };
  return null;
}

export function memoryChoice(m: MemoryLite): Choice | null {
  switch (m.choice_kind) {
    case 'ignore': return { kind: 'ignore' };
    case 'transfer': return m.account_id ? { kind: 'transfer', transfer_account_id: m.account_id } : null;
    case 'personal': return m.personal_category_id ? { kind: 'personal', is_personal: true, personal_category_id: m.personal_category_id } : null;
    case 'split':
      return m.account_id && m.business_use_pct
        ? { kind: 'split', account_id: m.account_id, tax_code_id: m.tax_code_id, business_pct: m.business_use_pct }
        : null;
    default:
      return m.account_id ? { kind: 'category', account_id: m.account_id, tax_code_id: m.tax_code_id, is_personal: m.is_personal } : null;
  }
}

export function ruleChoice(rule: RuleLike, ctx: EngineCtx): Choice | null {
  const a = rule.actions ?? {};
  const base = { rule_id: rule.id };
  if (a.ignore) return { ...base, kind: 'ignore' };
  if (a.transfer_account_id) return ctx.ledger ? { ...base, kind: 'transfer', transfer_account_id: a.transfer_account_id } : null;
  if (Array.isArray(a.split) && a.split.length > 0) return ctx.ledger ? { ...base, kind: 'split', split: a.split, tax_code_id: a.tax_code_id ?? null } : null;
  if (a.business_pct && a.account_id) {
    return ctx.ledger ? { ...base, kind: 'split', account_id: a.account_id, tax_code_id: a.tax_code_id ?? null, business_pct: a.business_pct } : null;
  }
  if (a.is_personal || a.personal_category_id) {
    const c = personalChoice(ctx, a.personal_category_id ?? null);
    return c ? { ...c, ...base } : null;
  }
  if (a.account_id) return ctx.ledger ? { ...base, kind: 'category', account_id: a.account_id, tax_code_id: a.tax_code_id ?? null } : null;
  return null;
}

/** Is this choice usable on this plan? Basic (no ledger) only sorts personal spending. */
export function choiceAllowed(c: Choice, ctx: EngineCtx): boolean {
  if (!ctx.ledger) return c.kind === 'personal' || c.kind === 'ignore';
  return true;
}

export function gatherSignals(tx: EngineTx, ctx: EngineCtx, ai?: AiAnswerLite | null): Signal[] {
  const signals: Signal[] = [];
  const moneyIn = Number(tx.amount) > 0;
  const push = (s: Signal | null) => {
    if (s && choiceAllowed(s.choice, ctx)) signals.push(s);
  };

  // 1. The business's own rules.
  const rule = firstMatchingRule(ctx.rules, {
    merchantKey: tx.merchantKey,
    description: tx.description,
    amount: tx.amount,
    date: tx.date,
    sourceAccountId: tx.sourceAccountId,
    plaidAccountId: tx.plaidAccountId,
  });
  if (rule) {
    const c = ruleChoice(rule, ctx);
    if (c) push({ source: 'rule', base: BASE_SCORE.rule, choice: c, detail: `Your rule` });
  }

  // 2. Transfer / card payment between own accounts.
  const pair = ctx.ledger ? ctx.transfers.get(tx.id) : undefined;
  if (pair) {
    const other = pair.outId === tx.id ? pair.inId : pair.outId;
    const otherAccount = pair.outId === tx.id ? pair.toAccountId : pair.fromAccountId;
    push({
      source: 'transfer',
      base: BASE_SCORE.transfer,
      choice: { kind: 'transfer', transfer_raw_id: other, transfer_account_id: otherAccount },
      detail: 'Matches money moving between your own accounts',
    });
  }

  // 3. Invoice payment.
  if (ctx.ledger && moneyIn && ctx.invoices.length > 0) {
    const m = matchInvoice({ amount: tx.amount, description: tx.description, date: tx.date }, ctx.invoices);
    if (m) {
      push({
        source: 'invoice',
        base: m.namedCustomer ? BASE_SCORE.invoice : BASE_SCORE.invoice - 8,
        choice: { kind: 'invoice', invoice_id: m.invoice.id },
        detail: `Matches the open invoice for ${m.invoice.clientName}`,
      });
    }
  }

  // 4. Merchant memory, and 5. recurrence (seen recently with the same answer).
  const mem = tx.merchantKey ? ctx.memory.get(tx.merchantKey) : undefined;
  if (mem) {
    const c = memoryChoice(mem);
    if (c) {
      push({
        source: 'memory',
        base: memoryStrength(mem.confirmations, mem.corrections),
        choice: c,
        detail: `You chose this for ${mem.display_name} ${mem.confirmations} time${mem.confirmations === 1 ? '' : 's'}`,
      });
      const recent = mem.last_choice_at && ctx.now.getTime() - new Date(mem.last_choice_at).getTime() <= RECURRENCE_DAYS * 86_400_000;
      if (recent && mem.corrections === 0) {
        push({ source: 'recurrence', base: BASE_SCORE.recurrence, choice: c, detail: 'Same as last month' });
      }
    }
  }

  // 6. Vendor library.
  const desc = normalise(tx.description);
  const vendor = ctx.vendors.find((v) => v.pattern && desc.includes(v.pattern));
  if (vendor) {
    const base = vendor.confidence === 'high' ? BASE_SCORE.vendor + 3 : BASE_SCORE.vendor;
    const personal = vendor.isPersonal || hintIsPersonal(vendor.hint);
    if (!ctx.ledger) {
      const cat = categoryForHint(vendor.hint, ctx.categories);
      if (cat) push({ source: 'vendor', base, choice: { kind: 'personal', is_personal: true, personal_category_id: cat.id }, detail: `Known merchant: ${vendor.display}` });
    } else if (personal) {
      const c = personalChoice(ctx, null);
      if (c) push({ source: 'vendor', base: base - 7, choice: c, detail: `${vendor.display} is usually personal` });
    } else {
      const acct = accountForHint(vendor.hint, ctx.accounts, moneyIn);
      if (acct) push({ source: 'vendor', base, choice: { kind: 'category', account_id: acct.id }, detail: `Known merchant: ${vendor.display}` });
    }
  }

  // 7. The bank's own category.
  if (tx.plaidCategory && knownHint(tx.plaidCategory)) {
    if (!ctx.ledger) {
      const cat = categoryForHint(tx.plaidCategory, ctx.categories);
      if (cat) push({ source: 'bank_category', base: BASE_SCORE.bank_category, choice: { kind: 'personal', is_personal: true, personal_category_id: cat.id }, detail: 'Your bank’s category' });
    } else {
      const acct = accountForHint(tx.plaidCategory, ctx.accounts, moneyIn);
      if (acct) push({ source: 'bank_category', base: BASE_SCORE.bank_category, choice: { kind: 'category', account_id: acct.id }, detail: 'Your bank’s category' });
    }
  }

  // 8. AI (batched per merchant by the service).
  if (ai) {
    let c: Choice | null = null;
    if (!ctx.ledger) c = ai.personal_category_id ? { kind: 'personal', is_personal: true, personal_category_id: ai.personal_category_id } : null;
    else if (ai.is_personal === true) c = personalChoice(ctx, null);
    else if (ai.account_id) c = { kind: 'category', account_id: ai.account_id };
    if (c) push({ source: 'ai', base: BASE_SCORE.ai[ai.confidence], choice: c, detail: ai.reasoning || 'AI suggestion' });
  }

  return signals;
}

export function sameChoice(a: Choice | null | undefined, b: Choice | null | undefined): boolean {
  if (!a || !b) return false;
  return choiceKey(a) === choiceKey(b) && (a.tax_code_id ?? null) === (b.tax_code_id ?? null);
}

/** Memory kind for a choice (invoice payments are not remembered per merchant). */
export function memoryKind(c: Choice): MemoryChoiceKind | null {
  if (c.kind === 'invoice') return null;
  return c.kind;
}

/**
 * Update merchant memory after a person decides.
 * - Same answer as remembered: one more confirmation, streak grows.
 * - Different answer: memory switches to it, the streak restarts and the
 *   correction is counted, so memory alone can't auto-post this merchant
 *   again (a rule can — one is created after 3 identical choices).
 */
export function applyLearning(
  prev: MemoryLite | undefined,
  merchantKey: string,
  display: string,
  choice: Choice,
  now: Date,
): MemoryLite | null {
  const kind = memoryKind(choice);
  if (!kind || !merchantKey) return null;
  const fields = {
    choice_kind: kind,
    account_id: kind === 'transfer' ? choice.transfer_account_id ?? null : choice.account_id ?? null,
    tax_code_id: choice.tax_code_id ?? null,
    is_personal: choice.is_personal ?? null,
    personal_category_id: choice.personal_category_id ?? null,
    business_use_pct: choice.business_pct ?? null,
  };
  if (!prev) {
    return {
      merchant_key: merchantKey, display_name: display || merchantKey, ...fields,
      confirmations: 1, corrections: 0, same_choice_streak: 1, always_asked: false, last_choice_at: now,
    };
  }
  const prevChoice = memoryChoice(prev);
  const transferish = kind === 'transfer' && prev.choice_kind === 'transfer' && prev.account_id === fields.account_id;
  if (transferish || sameChoice(prevChoice, { ...choice, rule_id: null, transfer_raw_id: null })) {
    return { ...prev, display_name: display || prev.display_name, confirmations: prev.confirmations + 1, same_choice_streak: prev.same_choice_streak + 1, last_choice_at: now };
  }
  return {
    ...prev, ...fields, display_name: display || prev.display_name,
    confirmations: 1,
    corrections: prev.corrections + 1,
    same_choice_streak: 1,
    always_asked: false,
    last_choice_at: now,
  };
}

/** Undo of an Autopilot post: count it against the merchant. */
export function applyUndo(prev: MemoryLite | undefined): MemoryLite | undefined {
  if (!prev) return prev;
  return { ...prev, corrections: prev.corrections + 1, same_choice_streak: 0, always_asked: false };
}

export function confidenceLabel(score: number): 'high' | 'medium' | 'low' {
  return score >= 90 ? 'high' : score >= 75 ? 'medium' : 'low';
}
