import { RuleLike, RuleTx, firstMatchingRule, ruleMatches, validateRule } from './rules-engine';
import { findTransferPairs, matchInvoice } from './transfer-match';

const tx = (over: Partial<RuleTx> = {}): RuleTx => ({
  merchantKey: 'tim hortons',
  description: 'TIM HORTONS #1234 TORONTO ON',
  amount: -4.5,
  date: '2026-11-14',
  sourceAccountId: 'bank1',
  plaidAccountId: 'plaid1',
  ...over,
});

const rule = (id: string, conditions: RuleLike['conditions'], priority = 100): RuleLike => ({
  id, priority, is_active: true, conditions, actions: { account_id: 'meals' },
});

describe('rules engine', () => {
  it('matches merchant, keyword, amount, direction, account and day together', () => {
    const r = rule('r', { merchant: 'tim hortons', keyword: 'hortons', amount_min: 1, amount_max: 10, direction: 'out', account_id: 'bank1', day_min: 10, day_max: 20 });
    expect(ruleMatches(r, tx())).toBe(true);
    expect(ruleMatches(r, tx({ amount: 4.5 }))).toBe(false);
    expect(ruleMatches(r, tx({ amount: -11 }))).toBe(false);
    expect(ruleMatches(r, tx({ sourceAccountId: 'bank2' }))).toBe(false);
    expect(ruleMatches(r, tx({ date: '2026-11-25' }))).toBe(false);
  });

  it('never matches a rule with no conditions or an inactive rule', () => {
    expect(ruleMatches(rule('r', {}), tx())).toBe(false);
    expect(ruleMatches({ ...rule('r', { merchant: 'tim hortons' }), is_active: false }, tx())).toBe(false);
  });

  it('carries over old vendor (exact) and account rules', () => {
    expect(ruleMatches(rule('r', { description_equals: 'tim hortons #1234 toronto on' }), tx())).toBe(true);
    expect(ruleMatches(rule('r', { plaid_account_id: 'plaid1' }), tx())).toBe(true);
  });

  it('picks by priority, then the more specific rule', () => {
    const broad = rule('broad', { keyword: 'tim' }, 100);
    const specific = rule('specific', { keyword: 'tim', direction: 'out' }, 100);
    const urgent = rule('urgent', { merchant: 'tim hortons' }, 1);
    expect(firstMatchingRule([broad, specific], tx())?.id).toBe('specific');
    expect(firstMatchingRule([broad, specific, urgent], tx())?.id).toBe('urgent');
  });

  it('validates rules', () => {
    expect(validateRule({}, { account_id: 'a' })).toMatch(/condition/);
    expect(validateRule({ keyword: 'x' }, {})).toMatch(/what the rule/);
    expect(validateRule({ keyword: 'x', amount_min: 10, amount_max: 5 }, { account_id: 'a' })).toMatch(/bigger/);
    expect(validateRule({ keyword: 'x' }, { split: [{ account_id: 'a', pct: 60 }, { account_id: 'b', pct: 30 }] })).toMatch(/100%/);
    expect(validateRule({ keyword: 'x' }, { account_id: 'a', business_pct: 120 })).toMatch(/1 to 99/);
    expect(validateRule({ keyword: 'x' }, { account_id: 'a', business_pct: 60 })).toBeNull();
  });
});

describe('transfer detection', () => {
  it('pairs equal and opposite lines between own accounts within 3 days', () => {
    const pairs = findTransferPairs([
      { id: 'out', amount: -500, date: '2026-11-01', accountId: 'chequing' },
      { id: 'in', amount: 500, date: '2026-11-03', accountId: 'visa' },
    ]);
    expect(pairs).toEqual([{ outId: 'out', inId: 'in', fromAccountId: 'chequing', toAccountId: 'visa', amount: 500, daysApart: 2 }]);
  });

  it('ignores same account, different amounts, far dates and unknown accounts', () => {
    expect(findTransferPairs([
      { id: 'a', amount: -500, date: '2026-11-01', accountId: 'chequing' },
      { id: 'b', amount: 500, date: '2026-11-01', accountId: 'chequing' },
      { id: 'c', amount: 499.99, date: '2026-11-01', accountId: 'visa' },
      { id: 'd', amount: 500, date: '2026-11-05', accountId: 'visa' },
      { id: 'e', amount: 500, date: '2026-11-01', accountId: null },
    ])).toEqual([]);
  });

  it('uses each line once and prefers the closest date', () => {
    const pairs = findTransferPairs([
      { id: 'out', amount: -100, date: '2026-11-10', accountId: 'chequing' },
      { id: 'far', amount: 100, date: '2026-11-12', accountId: 'savings' },
      { id: 'near', amount: 100, date: '2026-11-10', accountId: 'savings' },
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].inId).toBe('near');
  });
});

describe('invoice matching', () => {
  const invoices = [
    { id: 'i1', clientName: 'Acme Design Ltd', balanceDue: 1130, issueDate: '2026-10-01' },
    { id: 'i2', clientName: 'Northwind', balanceDue: 1130, issueDate: '2026-10-05' },
    { id: 'i3', clientName: 'Contoso', balanceDue: 250, issueDate: '2026-10-05' },
  ];

  it('matches when the deposit names the customer', () => {
    const m = matchInvoice({ amount: 1130, description: 'E-TRANSFER FROM ACME DESIGN', date: '2026-11-01' }, invoices);
    expect(m?.invoice.id).toBe('i1');
    expect(m?.namedCustomer).toBe(true);
  });

  it('matches a unique amount without a name', () => {
    expect(matchInvoice({ amount: 250, description: 'DEPOSIT', date: '2026-11-01' }, invoices)?.invoice.id).toBe('i3');
  });

  it('does not guess between two invoices with the same amount', () => {
    expect(matchInvoice({ amount: 1130, description: 'DEPOSIT', date: '2026-11-01' }, invoices)).toBeNull();
  });

  it('ignores money out and invoices issued after the deposit', () => {
    expect(matchInvoice({ amount: -250, description: 'x', date: '2026-11-01' }, invoices)).toBeNull();
    expect(matchInvoice({ amount: 250, description: 'x', date: '2026-09-01' }, invoices)).toBeNull();
  });
});
