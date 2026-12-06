import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, LessThanOrEqual, Repository } from 'typeorm';
import { CustomerReferral, ReferralCode } from '../entities/customer-referral.entity';
import { MailerService } from '../command-center/mailer.service';
import { ProgramSettingsService } from './program-settings.service';
import { DAY_MS, friendDiscountCents, holdUntil, makeCustomerCode, selfReferralReason } from './referral-rules';
import { ReferralStripe, frontendUrl } from './referral-stripe';

interface PaidLike { invoiceId: string | null; paidCents: number; customerId?: string | null }

const mask = (email: string | null) => {
  if (!email) return 'A friend';
  const [u, d] = email.split('@');
  return `${u.slice(0, 1)}${'•'.repeat(Math.max(2, Math.min(6, u.length - 1)))}@${d}`;
};

/**
 * Phase 40.9 D — customer give-get. Every business gets a share link.
 * A friend who joins with it gets 50% off their first month (a one-time
 * Stripe coupon at checkout). Once the friend's first payment has cleared
 * 30 days without a refund, the referrer gets one month of their own plan
 * as Stripe customer-balance credit, which comes off their next bill.
 */
@Injectable()
export class CustomerReferralsService {
  private readonly logger = new Logger(CustomerReferralsService.name);

  constructor(
    @InjectRepository(ReferralCode) private readonly codes: Repository<ReferralCode>,
    @InjectRepository(CustomerReferral) private readonly refs: Repository<CustomerReferral>,
    private readonly dataSource: DataSource,
    private readonly stripe: ReferralStripe,
    private readonly mailer: MailerService,
    private readonly program: ProgramSettingsService,
  ) {}

  shareUrl(code: string): string {
    return `${frontendUrl()}/sign-up?ref=${encodeURIComponent(code)}`;
  }

  /** The business's code, made on first use. */
  async codeFor(businessId: string): Promise<string> {
    const found = await this.codes.findOne({ where: { business_id: businessId } });
    if (found) return found.code;
    const rows: { name: string }[] = await this.dataSource.query(`SELECT name FROM businesses WHERE id = $1`, [businessId]);
    for (let i = 0; i < 6; i++) {
      const code = makeCustomerCode(rows[0]?.name);
      const taken: { n: number }[] = await this.dataSource.query(
        `SELECT (SELECT COUNT(*) FROM referral_partners WHERE referral_code = $1) + (SELECT COUNT(*) FROM referral_codes WHERE code = $1) AS n`, [code],
      );
      if (Number(taken[0]?.n ?? 0) > 0) continue;
      try {
        await this.codes.insert({ business_id: businessId, code });
        return code;
      } catch {
        const again = await this.codes.findOne({ where: { business_id: businessId } });
        if (again) return again.code;
      }
    }
    throw new Error('Could not create a referral code');
  }

  /** Settings, Refer a friend. */
  async mine(businessId: string) {
    const [code, settings] = await Promise.all([this.codeFor(businessId), this.program.get()]);
    const rows = await this.refs.find({ where: { referrer_business_id: businessId }, order: { created_at: 'DESC' }, take: 100 });
    const credited = rows.filter((r) => r.status === 'credited');
    return {
      code,
      url: this.shareUrl(code),
      friend_discount_pct: settings.friend_discount_pct,
      credit_months: settings.referrer_credit_months,
      hold_days: 30,
      totals: {
        joined: rows.filter((r) => r.status !== 'void').length,
        paying: rows.filter((r) => r.status === 'held' || r.status === 'credited').length,
        credited: credited.length,
        credit_cents: credited.reduce((a, r) => a + (r.credit_cents ?? 0), 0),
      },
      referrals: rows.map((r) => ({
        id: r.id,
        friend: mask(r.referred_email),
        status: r.status,
        joined_at: r.created_at,
        credit_due_at: r.status === 'held' ? r.credit_due_at : null,
        credited_at: r.credited_at,
        credit_cents: r.status === 'credited' ? r.credit_cents : null,
      })),
    };
  }

  async isReferred(userId: string): Promise<boolean> {
    return (await this.refs.count({ where: { referred_user_id: userId } })) > 0;
  }

  /** A signed-in user arrived with a customer code. */
  async attribute(code: string, userId: string, businessId: string | null): Promise<{ attributed: boolean; reason?: string }> {
    const owner = await this.codes.findOne({ where: { code } });
    if (!owner) return { attributed: false, reason: 'invalid_code' };
    if (await this.isReferred(userId)) return { attributed: false, reason: 'already_attributed' };

    const emailRows: { email: string }[] = await this.dataSource.query(`SELECT email FROM users WHERE auth_provider_id = $1 LIMIT 1`, [userId]);
    const email = emailRows[0]?.email?.toLowerCase() ?? null;
    const team: { email: string; clerk: string }[] = await this.dataSource.query(
      `SELECT u.email, u.auth_provider_id AS clerk FROM business_users bu JOIN users u ON u.id = bu.user_id WHERE bu.business_id = $1`, [owner.business_id],
    );
    const self = businessId === owner.business_id
      ? "the new user is on the referrer's own team"
      : selfReferralReason({ referredEmail: email, referrerEmails: team.map((t) => t.email), referredIsMember: team.some((t) => t.clerk === userId) });

    let paidBefore = false;
    if (businessId) {
      const sub: { n: number }[] = await this.dataSource.query(
        `SELECT COUNT(*)::int AS n FROM subscriptions WHERE business_id = $1 AND stripe_subscription_id IS NOT NULL`, [businessId],
      );
      paidBefore = Number(sub[0]?.n ?? 0) > 0;
    }
    const reason = self ?? (paidBefore ? 'already a paying customer' : null);

    try {
      await this.refs.insert({
        referrer_business_id: owner.business_id, code, referred_user_id: userId, referred_business_id: businessId,
        referred_email: email, status: reason ? 'void' : 'signed_up', void_reason: reason,
        fraud_flags: self ? [{ at: new Date().toISOString(), reason: `self-referral: ${self}` }] : [],
      });
    } catch {
      return { attributed: false, reason: 'already_attributed' };
    }
    if (reason) {
      this.logger.warn(`Customer referral refused (${code}): ${reason}`);
      return { attributed: false, reason: self ? 'self_referral' : 'existing_customer' };
    }
    this.logger.log(`Customer referral: ${code} -> user ${userId}`);
    return { attributed: true };
  }

  /**
   * Checkout: the friend's first-month coupon id, or null. Never blocks
   * checkout: any problem means no discount, not an error.
   */
  async friendCouponFor(businessId: string, priceId: string): Promise<string | null> {
    try {
      const ref = await this.refs.findOne({ where: { referred_business_id: businessId, status: 'signed_up' } });
      if (!ref || ref.first_invoice_id || !this.stripe.enabled) return null;
      const settings = await this.program.get();
      const price = await this.stripe.price(priceId);
      if (!price) return null;
      const cents = friendDiscountCents(price.unit_amount, price.interval, price.interval_count, settings.friend_discount_pct);
      if (cents <= 0) return null;
      const coupon = await this.stripe.friendCoupon(cents, settings.friend_discount_pct);
      await this.refs.update(ref.id, { discount_coupon: coupon });
      return coupon;
    } catch (err) {
      this.logger.warn(`Friend discount skipped for ${businessId}: ${(err as Error).message}`);
      return null;
    }
  }

  /** The friend's first paid invoice starts the referrer's 30-day credit clock. */
  async onPaid(businessId: string, inv: PaidLike): Promise<void> {
    if (inv.paidCents <= 0) return;
    const ref = await this.refs.findOne({ where: { referred_business_id: businessId, status: 'signed_up' } });
    if (!ref || ref.first_invoice_id) return;

    // Fraud: the friend paid with a card the referrer also uses.
    const referrer: { stripe_customer_id: string | null }[] = await this.dataSource.query(
      `SELECT stripe_customer_id FROM subscriptions WHERE business_id = $1 LIMIT 1`, [ref.referrer_business_id],
    );
    const referrerCustomer = referrer[0]?.stripe_customer_id;
    if (inv.invoiceId && referrerCustomer && this.stripe.enabled) {
      const [fp, theirs] = await Promise.all([this.stripe.invoiceCardFingerprint(inv.invoiceId), this.stripe.customerCardFingerprints(referrerCustomer)]);
      if (fp && theirs.includes(fp)) {
        await this.refs.update(ref.id, {
          status: 'void', first_invoice_id: inv.invoiceId, first_paid_at: new Date(), void_reason: 'paid with the same card as the referrer',
          fraud_flags: [...(ref.fraud_flags ?? []), { at: new Date().toISOString(), reason: 'same card as referrer' }],
        });
        this.logger.warn(`Customer referral ${ref.id} voided: same card as referrer`);
        return;
      }
    }

    const now = new Date();
    await this.refs.update(ref.id, { status: 'held', first_invoice_id: inv.invoiceId, first_paid_at: now, credit_due_at: holdUntil(now) });
    this.logger.log(`Customer referral ${ref.id}: friend paid, credit due ${holdUntil(now).toISOString().slice(0, 10)}`);
  }

  /** Refund on the friend's first invoice: no credit. After credit: flagged, never clawed back automatically. */
  async onRefund(invoiceId: string, full: boolean): Promise<void> {
    const ref = await this.refs.findOne({ where: { first_invoice_id: invoiceId } });
    if (!ref) return;
    if (ref.status === 'held') {
      await this.refs.update(ref.id, { status: 'void', void_reason: full ? 'first payment refunded' : 'first payment partly refunded' });
      this.logger.log(`Customer referral ${ref.id} voided: refund`);
    } else if (ref.status === 'credited') {
      await this.refs.update(ref.id, { fraud_flags: [...(ref.fraud_flags ?? []), { at: new Date().toISOString(), reason: 'friend refunded after the credit was given' }] });
    }
  }

  /** Daily: give the referrer their month once the hold has passed. */
  async runCredits(now = new Date()): Promise<{ credited: number; voided: number; failed: number }> {
    const due = await this.refs.find({ where: { status: 'held', credit_due_at: LessThanOrEqual(now) }, take: 200 });
    let credited = 0, voided = 0, failed = 0;
    if (!due.length) return { credited, voided, failed };
    const settings = await this.program.get();
    for (const ref of due) {
      try {
        const out = await this.creditOne(ref, settings.referrer_credit_months, settings.credits_per_year, now);
        if (out === 'credited') credited++; else voided++;
      } catch (err) {
        failed++;
        this.logger.error(`Referral credit ${ref.id} failed (will retry tomorrow): ${(err as Error).message}`);
      }
    }
    this.logger.log(`Referral credits: ${credited} given, ${voided} voided, ${failed} to retry`);
    return { credited, voided, failed };
  }

  /** Admin: credit a held referral now, skipping the rest of the hold. */
  async creditNow(id: string): Promise<{ status: 'credited' | 'void'; reason?: string | null }> {
    const ref = await this.refs.findOne({ where: { id } });
    if (!ref) throw new NotFoundException('Referral not found');
    if (ref.status !== 'held') throw new BadRequestException('Only a referral whose friend has paid (held) can be credited.');
    const settings = await this.program.get();
    const out = await this.creditOne(ref, settings.referrer_credit_months, settings.credits_per_year, new Date());
    const after = await this.refs.findOne({ where: { id } });
    return { status: out, reason: after?.void_reason ?? null };
  }

  private async creditOne(ref: CustomerReferral, months: number, perYear: number, now: Date): Promise<'credited' | 'void'> {
    const void_ = async (reason: string) => { await this.refs.update(ref.id, { status: 'void', void_reason: reason }); return 'void' as const; };
    const subs: { stripe_customer_id: string | null; status: string; is_comp: boolean; monthly_amount_cents: number | null }[] = await this.dataSource.query(
      `SELECT stripe_customer_id, status, is_comp, monthly_amount_cents FROM subscriptions WHERE business_id = $1 LIMIT 1`, [ref.referrer_business_id],
    );
    const sub = subs[0];
    if (!sub?.stripe_customer_id || sub.is_comp || !['active', 'past_due'].includes(sub.status) || !sub.monthly_amount_cents) {
      return void_('referrer has no paid plan to credit');
    }
    if (months <= 0) return void_('referrer credit is turned off');
    const lastYear: { n: number }[] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM customer_referrals WHERE referrer_business_id = $1 AND status = 'credited' AND credited_at > $2`,
      [ref.referrer_business_id, new Date(now.getTime() - 365 * DAY_MS)],
    );
    if (Number(lastYear[0]?.n ?? 0) >= perYear) return void_(`yearly limit of ${perYear} referral credits reached`);

    const cents = Math.round(sub.monthly_amount_cents * months);
    const txn = await this.stripe.credit(sub.stripe_customer_id, cents, `Referral credit: ${months} month${months === 1 ? '' : 's'} free`, `referral-credit-${ref.id}`, {
      program: 'customer_referral', referral_id: ref.id,
    });
    await this.refs.update(ref.id, { status: 'credited', credited_at: now, credit_cents: cents, stripe_balance_txn: txn });

    const owners: { email: string; full_name: string | null }[] = await this.dataSource.query(
      `SELECT u.email, u.full_name FROM business_users bu JOIN users u ON u.id = bu.user_id WHERE bu.business_id = $1 AND bu.role = 'owner'`, [ref.referrer_business_id],
    );
    const code = await this.codeFor(ref.referrer_business_id);
    for (const o of owners) {
      void this.mailer.send('referral_credit_earned', o.email, {
        firstName: o.full_name?.trim().split(/\s+/)[0] || 'there', friendLabel: 'Your friend',
        creditAmount: `$${(cents / 100).toFixed(2)} CAD`, referralUrl: this.shareUrl(code),
      }, { trigger: 'referrals:credit' }).catch(() => undefined);
    }
    return 'credited';
  }

  // ── Admin ───────────────────────────────────────────────────────────

  async adminList(status?: string) {
    const params: string[] = [];
    let where = '';
    if (status) { params.push(status); where = `WHERE cr.status = $1`; }
    return this.dataSource.query(`
      SELECT cr.*, b.name AS referrer_name, rb.name AS referred_name
        FROM customer_referrals cr
        LEFT JOIN businesses b ON b.id = cr.referrer_business_id
        LEFT JOIN businesses rb ON rb.id = cr.referred_business_id
        ${where}
       ORDER BY cr.created_at DESC
       LIMIT 500`, params);
  }

  async adminVoid(id: string, reason: string): Promise<{ success: true }> {
    const ref = await this.refs.findOne({ where: { id } });
    if (!ref) throw new NotFoundException('Referral not found');
    if (ref.status === 'credited') throw new BadRequestException('Already credited. Reverse it in Stripe if needed.');
    await this.refs.update(id, { status: 'void', void_reason: reason?.trim() || 'voided by an admin' });
    return { success: true };
  }
}
