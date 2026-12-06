import { chooseLedgerLink, nextFreeCode } from './bank-link';
import { accountForHint, categoryForHint } from './category-hints';

const accounts = [
  { id: 'cash', code: '1000', name: 'Cash and Bank', type: 'asset', subtype: 'bank', is_active: true },
  { id: 'cc', code: '2100', name: 'Credit Card Payable', type: 'liability', subtype: 'credit_card', is_active: true },
];

describe('chooseLedgerLink', () => {
  it('links the first chequing account to Cash and Bank', () => {
    expect(chooseLedgerLink({ name: 'Business Chequing', type: 'depository', subtype: 'checking', mask: '1234' }, accounts, new Set())).toEqual({ link: 'cash' });
  });

  it('links a credit card to Credit Card Payable', () => {
    expect(chooseLedgerLink({ name: 'Visa Infinite', type: 'credit', subtype: 'credit card', mask: '9876' }, accounts, new Set())).toEqual({ link: 'cc' });
  });

  it('creates a new account when the matching one is already linked', () => {
    const plan = chooseLedgerLink({ name: 'Savings', type: 'depository', subtype: 'savings', mask: '5555' }, accounts, new Set(['cash']));
    expect(plan).toEqual({ create: { code: '1001', name: 'Savings ••5555', type: 'asset', subtype: 'bank' } });
  });

  it('creates a second card account with the next free code', () => {
    const plan = chooseLedgerLink({ name: 'Mastercard', type: 'credit', subtype: 'credit card', mask: null }, accounts, new Set(['cc']));
    expect(plan).toEqual({ create: { code: '2101', name: 'Mastercard', type: 'liability', subtype: 'credit_card' } });
  });

  it('skips used codes', () => {
    expect(nextFreeCode(1000, new Set(['1001', '1002']))).toBe('1003');
  });
});

describe('category hints', () => {
  const ledger = [
    { id: 'm', name: 'Meals & Entertainment', type: 'expense' },
    { id: 'r', name: 'Revenue', type: 'revenue' },
    { id: 'f', name: 'Bank Fees & Charges', type: 'expense' },
  ];
  it('maps bank categories to accounts by name', () => {
    expect(accountForHint('FOOD_AND_DRINK', ledger, false)?.id).toBe('m');
    expect(accountForHint('BANK_FEES', ledger, false)?.id).toBe('f');
    expect(accountForHint('INCOME', ledger, true)?.id).toBe('r');
    expect(accountForHint('UNKNOWN_THING', ledger, false)).toBeNull();
  });
  it('maps to personal spending categories', () => {
    expect(categoryForHint('groceries', [{ id: 'g', name: 'Groceries' }])?.id).toBe('g');
  });
});
