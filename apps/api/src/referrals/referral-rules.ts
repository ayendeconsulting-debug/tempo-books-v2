import { companyDomain } from '../growth/contacts.service';

/**
 * Phase 40.9 D — the referral program's rules, kept pure so they are easy
 * to test and to read. No I/O here.
 */

export const DAY_MS = 86_400_000;
/** Commission and the referrer's credit both wait this long after a payment, in case of refunds. */
export const HOLD_DAYS = 30;

export interface ProgramSettings {
  /** Approve partner applications that pass every check without a person looking. */
  auto_approve: boolean;
  /** What a newly approved partner earns (the current rate). */
  default_commission_type: 'percentage' | 'flat';
  default_commission_value: number;
  /** Friend's discount on their first month (customer referrals). */
  friend_discount_pct: number;
  /** Months of the referrer's own plan credited per paying friend. */
  referrer_credit_months: number;
  /** Most referral credits one business can earn in 12 months; more go to review. */
  credits_per_year: number;
  /** More sign-ups than this on one partner code in 24 hours puts the partner on review hold. */
  signup_burst_per_day: number;
}

export const DEFAULT_PROGRAM: ProgramSettings = {
  auto_approve: true,
  default_commission_type: 'percentage',
  default_commission_value: 10,
  friend_discount_pct: 50,
  referrer_credit_months: 1,
  credits_per_year: 12,
  signup_burst_per_day: 10,
};

export function normalizeProgram(raw: Partial<ProgramSettings> | null | undefined): ProgramSettings {
  const p = { ...DEFAULT_PROGRAM, ...(raw ?? {}) };
  const num = (v: unknown, lo: number, hi: number, d: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };
  return {
    auto_approve: !!p.auto_approve,
    default_commission_type: p.default_commission_type === 'flat' ? 'flat' : 'percentage',
    default_commission_value: num(p.default_commission_value, 0, p.default_commission_type === 'flat' ? 1000 : 100, DEFAULT_PROGRAM.default_commission_value),
    friend_discount_pct: num(p.friend_discount_pct, 0, 100, DEFAULT_PROGRAM.friend_discount_pct),
    referrer_credit_months: num(p.referrer_credit_months, 0, 12, DEFAULT_PROGRAM.referrer_credit_months),
    credits_per_year: Math.round(num(p.credits_per_year, 0, 120, DEFAULT_PROGRAM.credits_per_year)),
    signup_burst_per_day: Math.round(num(p.signup_burst_per_day, 1, 1000, DEFAULT_PROGRAM.signup_burst_per_day)),
  };
}

export function holdUntil(paidAt: Date, days = HOLD_DAYS): Date {
  return new Date(paidAt.getTime() + days * DAY_MS);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Months an invoice covers (1 for monthly, 12 for annual). */
export function monthsCovered(start: Date, end: Date): number {
  const days = (end.getTime() - start.getTime()) / DAY_MS;
  return Math.max(1, Math.round(days / 30.44));
}

/**
 * Commission for one paid invoice, at the partner's rate:
 * percentage = share of what the customer actually paid (before tax);
 * flat = the flat amount for each month the invoice covers.
 */
export function commissionFor(
  partner: { commission_type: 'percentage' | 'flat'; commission_value: number | string },
  paidCents: number,
  periodStart: Date,
  periodEnd: Date,
): number {
  const rate = Number(partner.commission_value) || 0;
  if (paidCents <= 0 || rate <= 0) return 0;
  if (partner.commission_type === 'flat') return round2(rate * monthsCovered(periodStart, periodEnd));
  return round2((paidCents / 100) * (rate / 100));
}

/** Commission to take back when part (or all) of a payment is refunded. */
export function refundShare(commission: number, paidCents: number, newlyRefundedCents: number): number {
  if (paidCents <= 0 || newlyRefundedCents <= 0 || commission <= 0) return 0;
  return round2(commission * (Math.min(newlyRefundedCents, paidCents) / paidCents));
}

/** Friend's first-month discount in cents, from the plan price (annual plans use the monthly equivalent). */
export function friendDiscountCents(unitAmount: number, interval: string, intervalCount: number, pct: number): number {
  if (!unitAmount || pct <= 0) return 0;
  const months = (interval === 'year' ? 12 : interval === 'week' ? 0.25 : interval === 'day' ? 1 / 30 : 1) * (intervalCount || 1);
  return Math.round((unitAmount / months) * (pct / 100));
}

const DISPOSABLE = new Set([
  'mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com',
  'sharklasers.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'mintemail.com',
]);

export function emailDomain(email: string): string {
  return (email.split('@')[1] ?? '').toLowerCase().trim();
}

export function websiteDomain(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
    return u.hostname.toLowerCase().replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

export interface PartnerApplication {
  name: string;
  email: string;
  company?: string;
  website?: string;
  audience: string;
  type?: 'accountant' | 'community' | 'user' | 'bank';
  payout_method?: 'stripe' | 'etransfer';
  payout_email?: string;
  /** Ticked "send me partner tips and news" (CASL express consent). */
  marketing_consent?: boolean;
  /** Honeypot field: real people never fill it. */
  hp?: string;
}

export type ApplicationDecision = { decision: 'approve' | 'review' | 'reject'; reasons: string[] };

/**
 * The auto-approval rule. Reject obvious junk; approve only when every
 * check passes; anything else waits for a person in admin.
 */
export function decideApplication(
  a: PartnerApplication,
  ctx: { autoApprove: boolean; recentFromDomain: number; existingCustomerEmail: boolean },
): ApplicationDecision {
  const domain = emailDomain(a.email);
  if (a.hp?.trim()) return { decision: 'reject', reasons: ['spam check failed'] };
  if (DISPOSABLE.has(domain)) return { decision: 'reject', reasons: ['disposable email address'] };

  const reasons: string[] = [];
  if (!ctx.autoApprove) reasons.push('auto-approve is off');
  if (!companyDomain(a.email)) reasons.push('personal email address (not a business domain)');
  if ((a.audience ?? '').trim().length < 40) reasons.push('not enough about who they would refer');
  const site = websiteDomain(a.website);
  if (!site) reasons.push('no website');
  else if (companyDomain(a.email) && site !== domain && !site.endsWith(`.${domain}`) && !domain.endsWith(`.${site}`)) {
    reasons.push('email domain does not match website');
  }
  if (ctx.recentFromDomain >= 3) reasons.push('several applications from the same domain today');
  if (ctx.existingCustomerEmail) reasons.push('already a Tempo customer (use the customer referral link instead)');
  return reasons.length ? { decision: 'review', reasons } : { decision: 'approve', reasons: ['passed every check'] };
}

/** Why a referral looks like the referrer referring themself, or null if it doesn't. */
export function selfReferralReason(input: { referredEmail: string | null; referrerEmails: string[]; referredIsMember: boolean }): string | null {
  if (input.referredIsMember) return "the new user is on the referrer's own team";
  const email = input.referredEmail?.toLowerCase().trim();
  if (!email) return null;
  const mine = input.referrerEmails.map((e) => e.toLowerCase().trim());
  if (mine.includes(email)) return 'same email as the referrer';
  const d = companyDomain(email);
  if (d && mine.some((e) => companyDomain(e) === d)) return 'same company email domain as the referrer';
  return null;
}

/** URL-safe share code for a business: first word of the name plus 4 random characters. */
export function makeCustomerCode(businessName: string | null | undefined, rand: () => number = Math.random): string {
  const word = (businessName ?? '').toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().split(/\s+/)[0]?.slice(0, 12) || 'friend';
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let tail = '';
  for (let i = 0; i < 4; i++) tail += alphabet[Math.floor(rand() * alphabet.length)];
  return `${word}-${tail}`;
}

/** First day of the month, as YYYY-MM-DD. */
export function monthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

export interface PayableLine { id: string; partner_id: string; amount: number }

/**
 * Group payable commission into one line per partner. A partner whose net
 * is zero or less (clawbacks larger than earnings) is left out and carries over.
 */
export function groupForPayout(lines: PayableLine[]): { partners: { partner_id: string; total: number; ids: string[] }[]; total: number } {
  const by = new Map<string, { partner_id: string; total: number; ids: string[] }>();
  for (const l of lines) {
    const g = by.get(l.partner_id) ?? { partner_id: l.partner_id, total: 0, ids: [] };
    g.total = round2(g.total + Number(l.amount));
    g.ids.push(l.id);
    by.set(l.partner_id, g);
  }
  const partners = Array.from(by.values()).filter((g) => g.total > 0);
  return { partners, total: round2(partners.reduce((a, g) => a + g.total, 0)) };
}
