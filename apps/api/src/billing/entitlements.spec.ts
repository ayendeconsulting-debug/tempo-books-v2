import { PLAN_LIMITS, PLAN_MODE, hasFeature, canWrite, pastDueDaysLeft } from '@tempo/core';
import { aiCallCap } from './ai-cap';

describe('entitlements (@tempo/core)', () => {
  it('sets mode from plan', () => {
    expect(PLAN_MODE).toEqual({ basic: 'personal', pro: 'freelancer', business: 'business' });
  });

  it('matches the plan feature lists', () => {
    expect(hasFeature('basic', 'budgets')).toBe(true);
    expect(hasFeature('basic', 'ledger')).toBe(false);
    expect(hasFeature('pro', 'budgets')).toBe(true);
    expect(hasFeature('pro', 't2125')).toBe(true);
    expect(hasFeature('pro', 'payroll')).toBe(false);
    expect(hasFeature('business', 'payroll')).toBe(true);
    expect(hasFeature('business', 'budgets')).toBe(false);
    expect(hasFeature(null, 'bank_sync')).toBe(false);
  });

  it('has the agreed AI and seat limits', () => {
    expect(PLAN_LIMITS.basic).toEqual({ aiCallsPerMonth: 100, accountants: 0, viewers: 0 });
    expect(PLAN_LIMITS.pro).toEqual({ aiCallsPerMonth: 1000, accountants: 1, viewers: 0 });
    expect(PLAN_LIMITS.business).toEqual({ aiCallsPerMonth: 3000, accountants: 1, viewers: 3 });
  });

  it('AI cap follows the plan and is 0 before checkout', () => {
    expect(aiCallCap({ plan: 'pro', status: 'active' } as any)).toBe(1000);
    expect(aiCallCap({ plan: 'business', status: 'incomplete' } as any)).toBe(0);
  });

  it('read only and cancelled cannot write', () => {
    expect(canWrite('active')).toBe(true);
    expect(canWrite('past_due')).toBe(true);
    expect(canWrite('read_only')).toBe(false);
    expect(canWrite('cancelled')).toBe(false);
  });

  it('counts past-due grace days', () => {
    const since = new Date('2026-12-01T00:00:00Z');
    expect(pastDueDaysLeft(since, new Date('2026-12-03T00:00:00Z'))).toBe(5);
    expect(pastDueDaysLeft(since, new Date('2026-12-20T00:00:00Z'))).toBe(0);
  });
});
