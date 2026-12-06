/**
 * Phase 40.8 — replay test.
 *
 * Plays a sample year of a small business's bank lines through the pure
 * Autopilot engine week by week. A simulated owner confirms or corrects
 * every suggestion and undoes every wrong auto-post. We then check the
 * automation rate and that wrong auto-posts stay rare.
 */
import { normalizeMerchant } from './merchant';
import { Choice, combineSignals, decideAction, AUTO_RULE_STREAK, AutopilotMode } from './scoring';
import { EngineCtx, EngineTx, MemoryLite, applyLearning, applyUndo, gatherSignals, sameChoice } from './engine';
import { findTransferPairs } from './transfer-match';
import { RuleLike } from './rules-engine';

const ACC = {
  chequing: { id: 'chequing', name: 'Cash and Bank', type: 'asset', subtype: 'bank' },
  visa: { id: 'visa', name: 'Credit Card Payable', type: 'liability', subtype: 'credit_card' },
  meals: { id: 'meals', name: 'Meals & Entertainment', type: 'expense', subtype: null },
  software: { id: 'software', name: 'Software & Subscriptions', type: 'expense', subtype: null },
  office: { id: 'office', name: 'Office Expenses', type: 'expense', subtype: null },
  rent: { id: 'rent', name: 'Rent & Facilities', type: 'expense', subtype: null },
  utilities: { id: 'utilities', name: 'Utilities', type: 'expense', subtype: null },
  travel: { id: 'travel', name: 'Travel', type: 'expense', subtype: null },
  fees: { id: 'fees', name: 'Bank Fees & Charges', type: 'expense', subtype: null },
  revenue: { id: 'revenue', name: 'Revenue', type: 'revenue', subtype: null },
  draw: { id: 'draw', name: 'Owner Draw', type: 'equity', subtype: 'owner_draw' },
};

interface SimTx extends EngineTx { truth: Choice }

/** Deterministic pseudo-random numbers. */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

function sampleYear(): SimTx[] {
  const rand = rng(42);
  const out: SimTx[] = [];
  let n = 0;
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const add = (date: Date, description: string, amount: number, account: 'chequing' | 'visa', truth: Choice, plaidCategory: string | null = null) => {
    out.push({
      id: `t${++n}`, description, amount, date: day(date), merchantKey: normalizeMerchant(description).key,
      sourceAccountId: account, plaidAccountId: account, plaidCategory, truth,
    });
  };
  const cat = (id: string): Choice => ({ kind: 'category', account_id: id });
  const stores = ['0412', '1188', '2093', '0057'];
  const cities = ['TORONTO ON', 'MISSISSAUGA ON', 'NORTH YORK ON', 'OAKVILLE ON'];

  for (let d = new Date(Date.UTC(2025, 0, 1)); d < new Date(Date.UTC(2026, 0, 1)); d = new Date(d.getTime() + 86_400_000)) {
    const dom = d.getUTCDate();
    const dow = d.getUTCDay();
    const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

    // Monthly bills.
    if (dom === 1) add(d, 'PAD RENT KING ST PROPERTIES', -2200, 'chequing', cat('rent'));
    if (dom === 3) add(d, 'ROGERS *WIRELESS 8832 TORONTO ON', -95.4, 'visa', cat('utilities'), 'RENT_AND_UTILITIES');
    if (dom === 5) add(d, `ADOBE *CREATIVE CLD ${pick(stores)}`, -54.99, 'visa', cat('software'), 'GENERAL_SERVICES');
    if (dom === 6) add(d, 'GOOGLE *GSUITE_ACME', -16.8, 'visa', cat('software'));
    if (dom === 9) add(d, 'MONTHLY ACCOUNT FEE', -16.95, 'chequing', cat('fees'), 'BANK_FEES');
    if (dom === 12) add(d, 'TORONTO HYDRO ELEC', -120 - Math.round(rand() * 60), 'chequing', cat('utilities'));

    // Card payment: out of chequing, into the card, a day apart.
    if (dom === 20) {
      add(d, 'ONLINE BANKING PAYMENT VISA', -1500, 'chequing', { kind: 'transfer', transfer_account_id: 'visa' }, 'TRANSFER_OUT');
      add(new Date(d.getTime() + 86_400_000), 'PAYMENT - THANK YOU', 1500, 'visa', { kind: 'transfer', transfer_account_id: 'chequing' }, 'TRANSFER_IN');
    }

    // Customer deposits.
    if (dow === 2 && rand() < 0.6) add(d, `E-TRANSFER FROM ${pick(['NORTHWIND LTD', 'CONTOSO INC', 'FABRIKAM'])}`, Math.round(800 + rand() * 2400), 'chequing', cat('revenue'), 'INCOME');

    // Everyday spending.
    if (dow >= 1 && dow <= 5 && rand() < 0.5) add(d, `TIM HORTONS #${pick(stores)} ${pick(cities)}`, -(2 + Math.round(rand() * 900) / 100), 'visa', cat('meals'), 'FOOD_AND_DRINK');
    if (rand() < 0.15) add(d, `SQ *BLUE BOTTLE COFFEE ${pick(stores)} ${pick(cities)}`, -(5 + Math.round(rand() * 800) / 100), 'visa', cat('meals'), 'FOOD_AND_DRINK');
    if (rand() < 0.08) add(d, `STAPLES STORE #${pick(stores)} ${pick(cities)}`, -(20 + Math.round(rand() * 8000) / 100), 'visa', cat('office'), 'GENERAL_MERCHANDISE');
    if (rand() < 0.05) add(d, `UBER *TRIP HELP.UBER.COM`, -(12 + Math.round(rand() * 3000) / 100), 'visa', cat('travel'), 'TRANSPORTATION');
    // Personal groceries on the business card (owner draw).
    if (dow === 6 && rand() < 0.5) add(d, `LOBLAWS ${pick(stores)} ${pick(cities)}`, -(60 + Math.round(rand() * 9000) / 100), 'visa', cat('draw'), 'FOOD_AND_DRINK');
    // A mixed merchant: usually office supplies, sometimes personal.
    if (rand() < 0.1) add(d, `AMZN Mktp CA*${Math.floor(rand() * 1e6).toString(36).toUpperCase()}1`, -(15 + Math.round(rand() * 12000) / 100), 'visa', rand() < 0.7 ? cat('office') : cat('draw'));
    // One-off merchants nobody has seen.
    if (rand() < 0.04) add(d, `PURCHASE ${['ACME TOOLS', 'NORTH SUPPLY', 'PIXEL PRINT', 'DESK DEPOT', 'CITY PARKING'][Math.floor(rand() * 5)]} ${Math.floor(rand() * 9000)}`, -(10 + Math.round(rand() * 20000) / 100), 'visa', cat('office'));
    // A big equipment purchase now and then (over $2,500: never auto-posted).
    if (dom === 15 && rand() < 0.25) add(d, 'BEST BUY #0412 TORONTO ON', -3200, 'visa', cat('office'));
  }
  return out;
}

describe('Autopilot replay over a sample year', () => {
  it('automates most lines and rarely gets one wrong', () => {
    const txs = sampleYear();
    const memory = new Map<string, MemoryLite>();
    const rules: RuleLike[] = [];
    let confirmations = 0;
    const mode: AutopilotMode = 'auto';
    const stats = { lines: 0, auto: 0, autoWrong: 0, suggestedRight: 0, suggestedWrong: 0, review: 0, overLimitAuto: 0, secondHalf: { lines: 0, auto: 0 } };
    let recent: boolean[] = [];

    // Week by week, like bank sync.
    const byWeek = new Map<number, SimTx[]>();
    for (const t of txs) {
      const wk = Math.floor(new Date(String(t.date)).getTime() / (7 * 86_400_000));
      byWeek.set(wk, [...(byWeek.get(wk) ?? []), t]);
    }
    const posted = new Set<string>();

    for (const [, week] of [...byWeek.entries()].sort((a, b) => a[0] - b[0])) {
      const from = new Date(new Date(String(week[0].date)).getTime() - 3 * 86_400_000).toISOString().slice(0, 10);
      const to = String(week[week.length - 1].date);
      const pending = txs.filter((t) => !posted.has(t.id) && String(t.date) >= from && String(t.date) <= to);
      const pairs = findTransferPairs(pending.map((t) => ({ id: t.id, amount: t.amount, date: t.date, accountId: t.sourceAccountId })));
      const transfers = new Map(pairs.flatMap((p) => [[p.outId, p], [p.inId, p]] as const));
      const ctx: EngineCtx = {
        ledger: true, accounts: Object.values(ACC), categories: [], ownerDrawId: 'draw',
        rules, memory, vendors: [], transfers, invoices: [], now: new Date(String(week[week.length - 1].date)),
      };

      for (const t of week) {
        if (posted.has(t.id)) continue;
        stats.lines++;
        const secondHalf = String(t.date) >= '2025-07-01';
        if (secondHalf) stats.secondHalf.lines++;

        const combined = combineSignals(gatherSignals(t, ctx));
        const mem = memory.get(t.merchantKey);
        const correctionRate = recent.length ? recent.filter((x) => !x).length / recent.length : 0;
        const decision = decideAction({
          mode, combined, amountAbs: Math.abs(t.amount),
          merchantConfirmations: mem?.confirmations ?? 0, merchantCorrections: mem?.corrections ?? 0,
          locked: false, sourceAccountKnown: true, businessConfirmations: confirmations, correctionRate,
        });
        const choice = combined.winner?.choice ?? null;
        const right = (c: Choice | null) => !!c && (c.kind === 'transfer' && t.truth.kind === 'transfer' ? true : sameChoice({ ...c, rule_id: null, tax_code_id: null }, t.truth));

        if (decision.action === 'auto_post') {
          stats.auto++;
          if (secondHalf) stats.secondHalf.auto++;
          if (Math.abs(t.amount) > 2500) stats.overLimitAuto++;
          posted.add(t.id);
          if (choice?.kind === 'transfer' && choice.transfer_raw_id) posted.add(choice.transfer_raw_id);
          if (!right(choice)) {
            stats.autoWrong++;
            const undone = applyUndo(memory.get(t.merchantKey));
            if (undone) memory.set(t.merchantKey, undone);
            const learned = applyLearning(memory.get(t.merchantKey), t.merchantKey, t.merchantKey, t.truth, ctx.now);
            if (learned) memory.set(t.merchantKey, learned);
          }
          recent = [...recent, right(choice)].slice(-200);
          continue;
        }

        // The owner confirms (or corrects) the suggestion.
        if (decision.action === 'suggest') (right(choice) ? stats.suggestedRight++ : stats.suggestedWrong++);
        else stats.review++;
        confirmations++;
        recent = [...recent, decision.action !== 'suggest' || right(choice)].slice(-200);
        posted.add(t.id);
        if (t.truth.kind === 'transfer' && choice?.kind === 'transfer' && choice.transfer_raw_id) posted.add(choice.transfer_raw_id);
        const learned = applyLearning(memory.get(t.merchantKey), t.merchantKey, t.merchantKey, t.truth, ctx.now);
        if (learned) {
          memory.set(t.merchantKey, learned);
          const hasRule = rules.some((r) => r.conditions.merchant === t.merchantKey);
          if (!hasRule && learned.same_choice_streak >= AUTO_RULE_STREAK && learned.corrections === 0 && t.truth.kind === 'category') {
            rules.push({ id: `rule-${t.merchantKey}`, priority: 100, is_active: true, conditions: { merchant: t.merchantKey }, actions: { account_id: t.truth.account_id } });
          }
        }
      }
    }

    const automation = stats.auto / stats.lines;
    const automation2h = stats.secondHalf.auto / stats.secondHalf.lines;
    const wrongRate = stats.autoWrong / Math.max(1, stats.auto);
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({ ...stats, automation: +(automation * 100).toFixed(1), automation_second_half: +(automation2h * 100).toFixed(1), wrong_auto_posts_pct: +(wrongRate * 100).toFixed(2) }));

    expect(stats.lines).toBeGreaterThan(350);
    expect(stats.overLimitAuto).toBe(0);
    expect(automation2h).toBeGreaterThanOrEqual(0.8);
    expect(wrongRate).toBeLessThan(0.03);
  });
});
