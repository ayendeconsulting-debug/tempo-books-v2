import {
  commissionFor, decideApplication, friendDiscountCents, groupForPayout, holdUntil, makeCustomerCode, monthKey, monthsCovered,
  normalizeProgram, refundShare, selfReferralReason, websiteDomain, DAY_MS,
} from './referral-rules';
import { ReferralsService } from './referrals.service';

const app = (over: Record<string, unknown> = {}) => ({
  name: 'Kemi Adeyemi', email: 'kemi@adeyemicpa.ca', company: 'Adeyemi CPA', website: 'https://www.adeyemicpa.ca',
  audience: 'Bookkeeper with about 40 small business clients across the GTA, mostly trades.', ...over,
});
const ctx = { autoApprove: true, recentFromDomain: 0, existingCustomerEmail: false };

describe('partner application rule', () => {
  it('approves a business email that matches its website with a real description', () => {
    expect(decideApplication(app(), ctx)).toEqual({ decision: 'approve', reasons: ['passed every check'] });
  });

  it('sends personal email, thin descriptions, mismatched sites and bursts to review', () => {
    expect(decideApplication(app({ email: 'kemi@gmail.com' }), ctx).decision).toBe('review');
    expect(decideApplication(app({ audience: 'friends' }), ctx).reasons).toContain('not enough about who they would refer');
    expect(decideApplication(app({ website: 'someoneelse.com' }), ctx).reasons).toContain('email domain does not match website');
    expect(decideApplication(app(), { ...ctx, recentFromDomain: 3 }).decision).toBe('review');
    expect(decideApplication(app(), { ...ctx, existingCustomerEmail: true }).decision).toBe('review');
    expect(decideApplication(app(), { ...ctx, autoApprove: false }).reasons).toEqual(['auto-approve is off']);
  });

  it('rejects disposable addresses and the honeypot', () => {
    expect(decideApplication(app({ email: 'x@mailinator.com' }), ctx).decision).toBe('reject');
    expect(decideApplication(app({ hp: 'http://spam' }), ctx).decision).toBe('reject');
  });

  it('reads website domains loosely', () => {
    expect(websiteDomain('adeyemicpa.ca')).toBe('adeyemicpa.ca');
    expect(websiteDomain('https://WWW.Adeyemicpa.ca/about')).toBe('adeyemicpa.ca');
    expect(websiteDomain('')).toBeNull();
  });
});

describe('commission and refunds', () => {
  const start = new Date('2026-11-01T00:00:00Z');
  it('percentage is on what was paid; flat is per month covered', () => {
    expect(commissionFor({ commission_type: 'percentage', commission_value: 10 }, 2900, start, new Date('2026-12-01T00:00:00Z'))).toBe(2.9);
    expect(commissionFor({ commission_type: 'flat', commission_value: '5' }, 29000, start, new Date('2027-11-01T00:00:00Z'))).toBe(60);
    expect(commissionFor({ commission_type: 'percentage', commission_value: 10 }, 0, start, start)).toBe(0);
    expect(monthsCovered(start, new Date('2026-12-01T00:00:00Z'))).toBe(1);
  });

  it('refunds take back a proportional share', () => {
    expect(refundShare(2.9, 2900, 2900)).toBe(2.9);
    expect(refundShare(2.9, 2900, 1450)).toBe(1.45);
    expect(refundShare(2.9, 2900, 9999)).toBe(2.9);
    expect(refundShare(2.9, 2900, 0)).toBe(0);
  });

  it('holds for 30 days', () => {
    const at = new Date('2026-11-01T00:00:00Z');
    expect((holdUntil(at).getTime() - at.getTime()) / DAY_MS).toBe(30);
  });
});

describe('customer give-get', () => {
  it("friend's discount is half the monthly price, annual plans use the monthly equivalent", () => {
    expect(friendDiscountCents(2900, 'month', 1, 50)).toBe(1450);
    expect(friendDiscountCents(29000, 'year', 1, 50)).toBe(1208);
    expect(friendDiscountCents(2900, 'month', 1, 0)).toBe(0);
  });

  it('spots self-referrals', () => {
    expect(selfReferralReason({ referredEmail: 'a@acme.ca', referrerEmails: ['A@acme.ca'], referredIsMember: false })).toMatch(/same email/);
    expect(selfReferralReason({ referredEmail: 'b@acme.ca', referrerEmails: ['a@acme.ca'], referredIsMember: false })).toMatch(/domain/);
    expect(selfReferralReason({ referredEmail: 'b@gmail.com', referrerEmails: ['a@gmail.com'], referredIsMember: false })).toBeNull();
    expect(selfReferralReason({ referredEmail: null, referrerEmails: [], referredIsMember: true })).toMatch(/team/);
  });

  it('makes URL-safe codes', () => {
    expect(makeCustomerCode("Amara's Bakery & Co", () => 0)).toBe('amaras-aaaa');
    expect(makeCustomerCode(null, () => 0.999)).toMatch(/^friend-[a-z2-9]{4}$/);
  });

  it('clamps program settings', () => {
    expect(normalizeProgram({ friend_discount_pct: 400, credits_per_year: -2 } as any)).toMatchObject({ friend_discount_pct: 100, credits_per_year: 0, auto_approve: true });
  });
});

describe('payout grouping', () => {
  it('one line per partner; net zero or less carries over', () => {
    const g = groupForPayout([
      { id: '1', partner_id: 'p1', amount: 2.9 }, { id: '2', partner_id: 'p1', amount: 2.9 }, { id: '3', partner_id: 'p1', amount: -1.45 },
      { id: '4', partner_id: 'p2', amount: 2 }, { id: '5', partner_id: 'p2', amount: -3 },
    ]);
    expect(g.partners).toEqual([{ partner_id: 'p1', total: 4.35, ids: ['1', '2', '3'] }]);
    expect(g.total).toBe(4.35);
    expect(monthKey(new Date('2026-12-01T05:00:00Z'))).toBe('2026-12-01');
  });
});

describe('ReferralsService.onRefund', () => {
  function setup(rows: any[]) {
    const updates: any[] = [];
    const saved: any[] = [];
    const svc = new ReferralsService(
      {} as any, {} as any,
      { update: async (id: string, patch: any) => { updates.push({ id, ...patch }); }, save: async (x: any) => { saved.push(x); return x; }, create: (x: any) => x } as any,
      { query: async () => rows } as any,
      {} as any, {} as any, { onRefund: async () => undefined } as any, {} as any,
    );
    return { svc, updates, saved };
  }
  const row = (over: Record<string, unknown> = {}) => ({
    id: 'c1', partner_id: 'p1', referral_event_id: 'e1', period_start: '2026-11-01', period_end: '2026-12-01',
    commission_amount: '2.90', status: 'accrued', payout_batch_id: null, refunded_cents: 0, ...over,
  });

  it('voids unpaid commission on a full refund', async () => {
    const { svc, updates, saved } = setup([row()]);
    await svc.onRefund('in_1', 2900, 2900);
    expect(updates[0]).toMatchObject({ id: 'c1', status: 'voided', refunded_cents: 2900 });
    expect(saved).toHaveLength(0);
  });

  it('takes it back from the next payout when already paid, or on a partial refund', async () => {
    const paid = setup([row({ status: 'paid' })]);
    await paid.svc.onRefund('in_1', 2900, 2900);
    expect(paid.saved[0]).toMatchObject({ commission_amount: -2.9, status: 'accrued', partner_id: 'p1' });
    const partial = setup([row()]);
    await partial.svc.onRefund('in_1', 2900, 1450);
    expect(partial.saved[0]).toMatchObject({ commission_amount: -1.45 });
    expect(partial.updates[0]).toMatchObject({ refunded_cents: 1450 });
  });

  it('a repeated refund event only adjusts the difference', async () => {
    const { svc, saved } = setup([row({ refunded_cents: 1450 })]);
    await svc.onRefund('in_1', 2900, 1450);
    expect(saved).toHaveLength(0);
  });
});
