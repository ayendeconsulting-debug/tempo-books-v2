import {
  AI_CAP,
  Combined,
  DecideInput,
  Signal,
  combineSignals,
  decideAction,
  memoryStrength,
  shouldPause,
} from './scoring';

const cat = (account_id: string) => ({ kind: 'category' as const, account_id });
const sig = (source: Signal['source'], base: number, account = 'A'): Signal => ({ source, base, choice: cat(account), detail: '' });

describe('memoryStrength', () => {
  it('is zero for an unseen merchant', () => expect(memoryStrength(0, 0)).toBe(0));
  it('is a suggestion after one confirmation', () => expect(memoryStrength(1, 0)).toBeLessThan(90));
  it('is strong after two clean confirmations', () => expect(memoryStrength(2, 0)).toBeGreaterThanOrEqual(92));
  it('caps at 95', () => expect(memoryStrength(50, 0)).toBe(95));
  it('drops below auto-post after any correction', () => expect(memoryStrength(10, 1)).toBeLessThan(90));
});

describe('combineSignals', () => {
  it('returns no winner with no signals', () => {
    expect(combineSignals([]).winner).toBeNull();
  });

  it('adds a bonus when signals agree', () => {
    const c = combineSignals([sig('vendor', 72), sig('bank_category', 65)]);
    expect(c.score).toBe(75);
    expect(c.sources).toEqual(['vendor', 'bank_category']);
  });

  it('penalises a strong disagreement', () => {
    const c = combineSignals([sig('memory', 92, 'A'), sig('vendor', 72, 'B')]);
    expect(c.winner?.choice.account_id).toBe('A');
    expect(c.conflict).toBe(true);
    expect(c.score).toBe(82);
  });

  it('caps AI-only answers', () => {
    const c = combineSignals([sig('ai', 99)]);
    expect(c.aiOnly).toBe(true);
    expect(c.score).toBe(AI_CAP);
  });

  it('AI agreeing with memory is not AI-only', () => {
    const c = combineSignals([sig('memory', 92), sig('ai', 75)]);
    expect(c.aiOnly).toBe(false);
    expect(c.score).toBe(95);
  });

  it('never goes above 99', () => {
    const c = combineSignals([sig('rule', 97), sig('memory', 95), sig('vendor', 72), sig('ai', 75)]);
    expect(c.score).toBe(99);
  });
});

function input(over: Partial<DecideInput> & { combined?: Combined } = {}): DecideInput {
  return {
    mode: 'auto',
    combined: combineSignals([sig('memory', 93)]),
    amountAbs: 42,
    merchantConfirmations: 3,
    merchantCorrections: 0,
    locked: false,
    sourceAccountKnown: true,
    businessConfirmations: 120,
    correctionRate: 0.01,
    ...over,
  };
}

describe('decideAction safety rails', () => {
  it('auto-posts a trusted merchant', () => {
    expect(decideAction(input()).action).toBe('auto_post');
  });

  it('auto-posts the business’s own rule even for a new merchant', () => {
    const d = decideAction(input({ combined: combineSignals([sig('rule', 97)]), merchantConfirmations: 0 }));
    expect(d.action).toBe('auto_post');
  });

  it('auto-posts a matched transfer pair', () => {
    const transfer: Signal = { source: 'transfer', base: 96, choice: { kind: 'transfer', transfer_raw_id: 'x' }, detail: '' };
    expect(decideAction(input({ combined: combineSignals([transfer]), merchantConfirmations: 0 })).action).toBe('auto_post');
  });

  it('never auto-posts a first-time merchant from memory/vendor', () => {
    const d = decideAction(input({ combined: combineSignals([sig('vendor', 72), sig('bank_category', 65), sig('recurrence', 78)]), merchantConfirmations: 0 }));
    expect(d.action).toBe('suggest');
    expect(d.held).toContain('First time we have seen this merchant');
  });

  it('never auto-posts an AI-only guess', () => {
    const d = decideAction(input({ combined: combineSignals([sig('ai', 75)]), merchantConfirmations: 0 }));
    expect(d.action).toBe('suggest');
    expect(d.held).toContain('Only the AI guessed this');
  });

  it('holds a merchant confirmed only once', () => {
    const d = decideAction(input({ combined: combineSignals([sig('memory', memoryStrength(1, 0)), sig('vendor', 72)]), merchantConfirmations: 1 }));
    expect(d.action).toBe('suggest');
  });

  it('holds a merchant that was ever corrected', () => {
    const d = decideAction(input({ combined: combineSignals([sig('memory', 93)]), merchantCorrections: 1 }));
    expect(d.action).toBe('suggest');
  });

  it('holds amounts over $2,500', () => {
    const d = decideAction(input({ amountAbs: 2500.01 }));
    expect(d.action).toBe('suggest');
    expect(d.held.join()).toMatch(/Over \$2,500/);
    expect(decideAction(input({ amountAbs: 2500 })).action).toBe('auto_post');
  });

  it('holds dates in locked periods', () => {
    expect(decideAction(input({ locked: true })).action).toBe('suggest');
  });

  it('holds when the bank account is not linked', () => {
    expect(decideAction(input({ sourceAccountKnown: false })).action).toBe('suggest');
  });

  it('stays in suggest for the first 50 confirmations', () => {
    const d = decideAction(input({ businessConfirmations: 49 }));
    expect(d.action).toBe('suggest');
    expect(d.held.join()).toMatch(/Still learning \(49 of 50/);
    expect(decideAction(input({ businessConfirmations: 50 })).action).toBe('auto_post');
  });

  it('holds when corrections are above 5%', () => {
    expect(decideAction(input({ correctionRate: 0.051 })).action).toBe('suggest');
  });

  it('respects Suggest only and Off', () => {
    expect(decideAction(input({ mode: 'suggest' })).action).toBe('suggest');
    expect(decideAction(input({ mode: 'off' })).action).toBe('review');
  });

  it('sends low scores to review', () => {
    expect(decideAction(input({ combined: combineSignals([sig('ai', 40)]) })).action).toBe('review');
  });

  it('never auto-posts invoice matches', () => {
    const inv: Signal = { source: 'invoice', base: 88, choice: { kind: 'invoice', invoice_id: 'i' }, detail: '' };
    expect(decideAction(input({ combined: combineSignals([inv]) })).action).toBe('suggest');
  });
});

describe('shouldPause', () => {
  it('waits for a sample before pausing', () => expect(shouldPause(5, 2)).toBe(false));
  it('pauses above 5% corrections', () => expect(shouldPause(90, 6)).toBe(true));
  it('does not pause at 5% or less', () => expect(shouldPause(95, 5)).toBe(false));
});
