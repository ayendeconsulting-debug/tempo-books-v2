import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { ReferralPartner } from '../entities/referral-partner.entity';
import { ReferralEvent } from '../entities/referral-event.entity';
import { ReferralCommission } from '../entities/referral-commission.entity';
import { MailerService } from '../command-center/mailer.service';
import { GrowthBus } from '../growth/growth-bus';
import { CustomerReferralsService } from './customer-referrals.service';
import { ProgramSettingsService } from './program-settings.service';
import { commissionFor, holdUntil, refundShare, selfReferralReason, DAY_MS } from './referral-rules';
import { partnerDashboardUrl } from './referral-stripe';

/** One paid Stripe invoice, as the commission engine needs it. */
export interface PaidInvoice {
  invoiceId: string | null;
  /** Amount the customer actually paid, before tax, in cents. */
  paidCents: number;
  periodStart: Date;
  periodEnd: Date;
  /** Stripe customer of the paying business (customer-referral fraud check). */
  customerId?: string | null;
}

/** Clerk user ids -> business: users.auth_provider_id holds the Clerk id. */
const SIGNUP_FOR_BUSINESS = `
  SELECT re.id, re.partner_id, re.user_id
    FROM referral_events re
    JOIN users u ON u.auth_provider_id = re.user_id
    JOIN business_users bu ON bu.user_id = u.id
   WHERE bu.business_id = $1 AND re.event_type = 'signup'
   ORDER BY re.created_at ASC
   LIMIT 1`;

@Injectable()
export class ReferralsService {
  private readonly logger = new Logger(ReferralsService.name);

  constructor(
    @InjectRepository(ReferralPartner)
    private readonly partnerRepo: Repository<ReferralPartner>,
    @InjectRepository(ReferralEvent)
    private readonly eventRepo: Repository<ReferralEvent>,
    @InjectRepository(ReferralCommission)
    private readonly commissionRepo: Repository<ReferralCommission>,
    private readonly dataSource: DataSource,
    private readonly mailer: MailerService,
    private readonly bus: GrowthBus,
    private readonly customers: CustomerReferralsService,
    private readonly program: ProgramSettingsService,
  ) {}

  // ── Partner CRUD ──────────────────────────────────────────────────────

  async listPartners() {
    return this.dataSource.query(`
      SELECT
        rp.*,
        COALESCE(ev.click_count, 0)::int       AS click_count,
        COALESCE(ev.signup_count, 0)::int       AS signup_count,
        COALESCE(ev.conversion_count, 0)::int   AS conversion_count,
        COALESCE(cm.total_earned, 0)::numeric   AS total_earned,
        COALESCE(cm.held, 0)::numeric           AS held,
        COALESCE(cm.payable, 0)::numeric        AS payable
      FROM referral_partners rp
      LEFT JOIN (
        SELECT partner_id,
          COUNT(*) FILTER (WHERE event_type = 'click')     AS click_count,
          COUNT(*) FILTER (WHERE event_type = 'signup')    AS signup_count,
          COUNT(*) FILTER (WHERE event_type = 'converted') AS conversion_count
        FROM referral_events GROUP BY partner_id
      ) ev ON ev.partner_id = rp.id
      LEFT JOIN (
        SELECT partner_id,
          SUM(commission_amount) FILTER (WHERE status <> 'voided') AS total_earned,
          SUM(commission_amount) FILTER (WHERE status = 'accrued' AND hold_until > now()) AS held,
          SUM(commission_amount) FILTER (WHERE status = 'accrued' AND hold_until <= now()) AS payable
        FROM referral_commissions GROUP BY partner_id
      ) cm ON cm.partner_id = rp.id
      ORDER BY (rp.status = 'pending') DESC, rp.created_at DESC
    `);
  }

  async getPartner(id: string) {
    const rows = await this.dataSource.query(`
      SELECT rp.*,
        COALESCE(ev.click_count, 0)::int AS click_count,
        COALESCE(ev.signup_count, 0)::int AS signup_count,
        COALESCE(ev.conversion_count, 0)::int AS conversion_count,
        COALESCE(cm.total_earned, 0)::numeric AS total_earned,
        COALESCE(cm.total_accrued, 0)::numeric AS total_accrued,
        COALESCE(cm.total_paid, 0)::numeric AS total_paid
      FROM referral_partners rp
      LEFT JOIN (
        SELECT partner_id,
          COUNT(*) FILTER (WHERE event_type = 'click') AS click_count,
          COUNT(*) FILTER (WHERE event_type = 'signup') AS signup_count,
          COUNT(*) FILTER (WHERE event_type = 'converted') AS conversion_count
        FROM referral_events GROUP BY partner_id
      ) ev ON ev.partner_id = rp.id
      LEFT JOIN (
        SELECT partner_id,
          SUM(commission_amount) FILTER (WHERE status <> 'voided') AS total_earned,
          SUM(commission_amount) FILTER (WHERE status = 'accrued') AS total_accrued,
          SUM(commission_amount) FILTER (WHERE status = 'paid') AS total_paid
        FROM referral_commissions GROUP BY partner_id
      ) cm ON cm.partner_id = rp.id
      WHERE rp.id = $1
    `, [id]);
    if (!rows.length) throw new NotFoundException('Partner not found');
    return rows[0];
  }

  async createPartner(dto: {
    name: string;
    type: 'bank' | 'accountant' | 'user' | 'community';
    email: string;
    referral_code?: string;
    commission_type?: 'percentage' | 'flat';
    commission_value?: number;
    notes?: string;
    payout_method?: 'stripe' | 'etransfer' | null;
    payout_email?: string | null;
  }, actor?: string) {
    const code = dto.referral_code?.trim().toLowerCase() || this.slugify(dto.name);
    this.assertCodeShape(code);
    if (!(await this.codeIsFree(code))) throw new ConflictException(`Referral code "${code}" is already taken`);
    const settings = await this.program.get();
    return this.partnerRepo.save(this.partnerRepo.create({
      name: dto.name.trim(), type: dto.type, email: dto.email.trim().toLowerCase(),
      referral_code: code, commission_type: dto.commission_type ?? settings.default_commission_type,
      commission_value: dto.commission_value ?? settings.default_commission_value, notes: dto.notes?.trim() || null, is_active: true,
      status: 'approved', decided_at: new Date(), decided_by: actor ?? 'admin', decision_reason: 'added by an admin',
      payout_method: dto.payout_method ?? null, payout_email: dto.payout_email?.trim().toLowerCase() || null,
    }));
  }

  async updatePartner(id: string, dto: {
    commission_type?: 'percentage' | 'flat'; commission_value?: number;
    is_active?: boolean; notes?: string; email?: string;
    payout_method?: 'stripe' | 'etransfer' | null; payout_email?: string | null;
  }) {
    const partner = await this.partnerRepo.findOne({ where: { id } });
    if (!partner) throw new NotFoundException('Partner not found');
    if (dto.commission_type !== undefined) partner.commission_type = dto.commission_type;
    if (dto.commission_value !== undefined) partner.commission_value = dto.commission_value;
    if (dto.is_active !== undefined) partner.is_active = dto.is_active;
    if (dto.notes !== undefined) partner.notes = dto.notes?.trim() || null;
    if (dto.email !== undefined) partner.email = dto.email.trim().toLowerCase();
    if (dto.payout_method !== undefined) partner.payout_method = dto.payout_method || null;
    if (dto.payout_email !== undefined) partner.payout_email = dto.payout_email?.trim().toLowerCase() || null;
    return this.partnerRepo.save(partner);
  }

  /** Partner and customer codes share one namespace (both use ?ref=code). */
  async codeIsFree(code: string): Promise<boolean> {
    const rows: { n: number }[] = await this.dataSource.query(
      `SELECT (SELECT COUNT(*) FROM referral_partners WHERE referral_code = $1) + (SELECT COUNT(*) FROM referral_codes WHERE code = $1) AS n`, [code],
    );
    return Number(rows[0]?.n ?? 0) === 0;
  }

  assertCodeShape(code: string): void {
    if (code.length < 3 || code.length > 50)
      throw new BadRequestException('Referral code must be between 3 and 50 characters');
    if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(code))
      throw new BadRequestException('Referral code must be URL-safe lowercase. Cannot start or end with a hyphen.');
  }

  // ── Referral Attribution ──────────────────────────────────────────────

  async trackClick(referralCode: string, metadata?: Record<string, any>): Promise<{ tracked: boolean }> {
    const code = String(referralCode ?? '').trim().toLowerCase();
    const partner = await this.partnerRepo.findOne({ where: { referral_code: code, is_active: true, status: 'approved' } });
    if (!partner) return { tracked: false }; // customer codes and unknown codes: nothing to count
    await this.eventRepo.save(this.eventRepo.create({
      partner_id: partner.id, event_type: 'click', user_id: null, metadata: metadata ?? null,
    }));
    return { tracked: true };
  }

  /**
   * A signed-in user arrived with a ?ref= code. Partner codes earn the
   * partner commission; customer codes start the give-get. Self-referrals
   * are refused and noted for review.
   */
  async attributeSignup(userId: string, referralCode: string, businessId?: string): Promise<{ attributed: boolean; reason?: string }> {
    const code = String(referralCode ?? '').trim().toLowerCase();
    if (!code) return { attributed: false, reason: 'invalid_code' };
    const existing = await this.eventRepo.findOne({ where: { user_id: userId, event_type: 'signup' } });
    if (existing) return { attributed: false, reason: 'already_attributed' };

    const partner = await this.partnerRepo.findOne({ where: { referral_code: code } });
    if (!partner) return this.customers.attribute(code, userId, businessId ?? null);
    if (!partner.is_active || partner.status !== 'approved') return { attributed: false, reason: 'invalid_code' };
    if (await this.customers.isReferred(userId)) return { attributed: false, reason: 'already_attributed' };

    const email = await this.userEmail(userId);
    const self = selfReferralReason({ referredEmail: email, referrerEmails: [partner.email], referredIsMember: false });
    if (self) {
      await this.flagPartner(partner, `self-referral refused: ${self}`, false);
      return { attributed: false, reason: 'self_referral' };
    }

    await this.eventRepo.save(this.eventRepo.create({ partner_id: partner.id, event_type: 'signup', user_id: userId }));
    this.logger.log('Referral signup — user: ' + userId + ' partner: ' + partner.name);

    // Fraud: a burst of sign-ups on one code holds payouts until a person looks.
    const settings = await this.program.get();
    const recent = await this.eventRepo.createQueryBuilder('e')
      .where('e.partner_id = :id AND e.event_type = :t AND e.created_at > :since', { id: partner.id, t: 'signup', since: new Date(Date.now() - DAY_MS) })
      .getCount();
    if (recent > settings.signup_burst_per_day && !partner.review_hold) {
      await this.flagPartner(partner, `${recent} sign-ups in 24 hours`, true);
    }

    this.bus.emit('referral.signed_up', { email: partner.email, partner_id: partner.id, first_name: partner.name.split(' ')[0] });
    void this.mailer.send('partner_referral_signed_up', partner.email, {
      name: partner.name.split(' ')[0] || partner.name, referredLabel: 'A new business', dashboardUrl: partnerDashboardUrl(partner.email),
    }, { trigger: 'referrals:signup' }).catch(() => undefined);
    return { attributed: true };
  }

  async flagPartner(partner: ReferralPartner, reason: string, hold: boolean): Promise<void> {
    partner.fraud_flags = [...(partner.fraud_flags ?? []), { at: new Date().toISOString(), reason }].slice(-20);
    if (hold) partner.review_hold = true;
    await this.partnerRepo.save(partner);
    this.logger.warn(`Partner ${partner.referral_code} flagged: ${reason}${hold ? ' (payouts held)' : ''}`);
  }

  private async userEmail(clerkUserId: string): Promise<string | null> {
    const rows: { email: string }[] = await this.dataSource.query(`SELECT email FROM users WHERE auth_provider_id = $1 LIMIT 1`, [clerkUserId]);
    return rows[0]?.email ?? null;
  }

  // ── Commission Engine ─────────────────────────────────────────────────

  /**
   * invoice.paid for a business. Partner referral: commission at the
   * partner's rate, held 30 days. Customer referral: the referrer's credit
   * clock starts on the friend's first payment.
   */
  async processPaymentCommission(businessId: string, inv: PaidInvoice): Promise<void> {
    try {
      await this.customers.onPaid(businessId, inv);
    } catch (err) {
      this.logger.error(`Customer referral on payment failed: ${(err as Error).message}`);
    }
    if (inv.paidCents <= 0) return; // nothing paid, nothing earned

    const signupRows: { id: string; partner_id: string; user_id: string }[] = await this.dataSource.query(SIGNUP_FOR_BUSINESS, [businessId]);
    if (!signupRows.length) return;
    const signupEvent = signupRows[0];

    const partner = await this.partnerRepo.findOne({ where: { id: signupEvent.partner_id } });
    if (!partner || !partner.is_active || partner.status !== 'approved') return;

    // First payment = conversion.
    let convertedEvent = await this.eventRepo.findOne({
      where: { partner_id: partner.id, user_id: signupEvent.user_id, event_type: 'converted' },
    });
    if (!convertedEvent) {
      const subRows: { id: string }[] = await this.dataSource.query(
        `SELECT id FROM subscriptions WHERE business_id = $1 LIMIT 1`, [businessId],
      );
      convertedEvent = await this.eventRepo.save(this.eventRepo.create({
        partner_id: partner.id, event_type: 'converted',
        user_id: signupEvent.user_id, subscription_id: subRows[0]?.id ?? null,
      }));
      this.logger.log('Referral conversion — partner: ' + partner.name + ' user: ' + signupEvent.user_id);
    }

    // Once per invoice (Stripe retries webhooks), else once per period.
    const pStart = inv.periodStart.toISOString().split('T')[0];
    const pEnd = inv.periodEnd.toISOString().split('T')[0];
    const dupRows: { id: string }[] = inv.invoiceId
      ? await this.dataSource.query(
        `SELECT id FROM referral_commissions WHERE partner_id = $1 AND stripe_invoice_id = $2 AND commission_amount > 0`, [partner.id, inv.invoiceId])
      : await this.dataSource.query(
        `SELECT id FROM referral_commissions WHERE partner_id = $1 AND referral_event_id = $2 AND period_start = $3 AND period_end = $4`,
        [partner.id, convertedEvent.id, pStart, pEnd]);
    if (dupRows.length) return;

    const commissionAmount = commissionFor(partner, inv.paidCents, inv.periodStart, inv.periodEnd);
    if (commissionAmount <= 0) return;

    await this.commissionRepo.save(this.commissionRepo.create({
      partner_id: partner.id, referral_event_id: convertedEvent.id,
      period_start: pStart, period_end: pEnd,
      mrr_amount: inv.paidCents / 100, commission_amount: commissionAmount, status: 'accrued',
      hold_until: holdUntil(new Date()), stripe_invoice_id: inv.invoiceId,
    }));

    this.logger.log(`Commission accrued (held 30 days) — partner: ${partner.name} paid: $${(inv.paidCents / 100).toFixed(2)} commission: $${commissionAmount.toFixed(2)}`);
  }

  /**
   * A refund on an invoice. Unpaid commission on a fully refunded payment
   * is voided; anything else gets a negative line that comes off the
   * partner's next payout. The friend's pending credit is voided too.
   */
  async onRefund(invoiceId: string, paidCents: number, refundedTotalCents: number): Promise<{ adjusted: number }> {
    try {
      await this.customers.onRefund(invoiceId, refundedTotalCents >= paidCents);
    } catch (err) {
      this.logger.error(`Customer referral refund failed: ${(err as Error).message}`);
    }
    const rows = await this.dataSource.query(
      `SELECT * FROM referral_commissions WHERE stripe_invoice_id = $1 AND commission_amount > 0 AND status <> 'voided'`, [invoiceId],
    ) as ReferralCommission[];
    let adjusted = 0;
    for (const row of rows) {
      const seen = Number(row.refunded_cents ?? 0);
      const delta = refundedTotalCents - seen;
      if (delta <= 0) continue;
      const amount = Number(row.commission_amount);
      const untouched = row.status === 'accrued' && !row.payout_batch_id && seen === 0;
      if (untouched && refundedTotalCents >= paidCents) {
        await this.commissionRepo.update(row.id, { status: 'voided', refunded_cents: refundedTotalCents, note: 'Payment refunded' });
      } else {
        const back = refundShare(amount, paidCents, delta);
        if (back > 0) {
          await this.commissionRepo.save(this.commissionRepo.create({
            partner_id: row.partner_id, referral_event_id: row.referral_event_id,
            period_start: row.period_start, period_end: row.period_end,
            mrr_amount: -(delta / 100), commission_amount: -back, status: 'accrued',
            hold_until: new Date(), stripe_invoice_id: invoiceId, note: 'Refund: commission taken back',
          }));
        }
        await this.commissionRepo.update(row.id, { refunded_cents: refundedTotalCents });
      }
      adjusted++;
    }
    if (adjusted) this.logger.log(`Refund on ${invoiceId}: ${adjusted} commission line(s) adjusted`);
    return { adjusted };
  }

  /** Checkout: friend's first-month coupon (customer referrals only). */
  friendCouponFor(businessId: string, priceId: string): Promise<string | null> {
    return this.customers.friendCouponFor(businessId, priceId);
  }

  /** List commissions, optionally filtered by partner (FR-35). */
  async listCommissions(partnerId?: string) {
    let query = `
      SELECT rc.*, rp.name AS partner_name, rp.referral_code,
        CASE WHEN rc.status = 'accrued' AND rc.payout_batch_id IS NOT NULL THEN 'in_payout'
             WHEN rc.status = 'accrued' AND rc.hold_until > now() THEN 'held'
             WHEN rc.status = 'accrued' THEN 'payable'
             ELSE rc.status::text END AS state
      FROM referral_commissions rc
      JOIN referral_partners rp ON rp.id = rc.partner_id`;
    const params: string[] = [];
    if (partnerId) { query += ` WHERE rc.partner_id = $1`; params.push(partnerId); }
    query += ` ORDER BY rc.created_at DESC LIMIT 1000`;
    return this.dataSource.query(query, params);
  }

  /** Admin: make a held line payable now (it joins the next batch). */
  async releaseHold(id: string): Promise<boolean> {
    const r = await this.commissionRepo.createQueryBuilder().update()
      .set({ hold_until: new Date(), note: () => `COALESCE(note || '; ', '') || 'Hold released by an admin'` })
      .where('id = :id AND status = :s AND payout_batch_id IS NULL AND hold_until > now()', { id, s: 'accrued' })
      .execute();
    return (r.affected ?? 0) > 0;
  }

  /** Void commissions by hand (paying is done through payout batches). */
  async bulkUpdateCommissions(ids: string[], status: 'paid' | 'voided', paidAt?: string): Promise<{ updated: number }> {
    if (!ids.length) return { updated: 0 };
    if (status === 'paid') throw new BadRequestException('Commission is paid through a monthly payout batch (Payouts tab).');
    const result = await this.commissionRepo.createQueryBuilder().update()
      .set({ status, note: 'Voided by an admin' })
      .where({ id: In(ids), status: 'accrued' })
      .andWhere('payout_batch_id IS NULL')
      .execute();
    void paidAt;
    this.logger.log('Commissions voided — count: ' + (result.affected ?? 0));
    return { updated: result.affected ?? 0 };
  }

  // ── Partner Dashboard ───────────────────────────────────────────────

  /** Generate a signed magic-link URL for a partner's dashboard. */
  async generateDashboardLink(partnerId: string): Promise<{ url: string }> {
    const partner = await this.partnerRepo.findOne({ where: { id: partnerId } });
    if (!partner) throw new NotFoundException('Partner not found');
    return { url: partnerDashboardUrl(partner.email) };
  }

  /** Fetch all dashboard data for a partner by email (FR-38 to FR-41). */
  async getPartnerDashboardData(email: string) {
    const partner = await this.partnerRepo.findOne({ where: { email: email.toLowerCase().trim(), status: 'approved' } });
    if (!partner) throw new NotFoundException('Partner not found');

    const [summary] = await this.dataSource.query(`
      SELECT
        COALESCE(COUNT(*) FILTER (WHERE event_type = 'click'), 0)::int AS clicks,
        COALESCE(COUNT(*) FILTER (WHERE event_type = 'signup'), 0)::int AS signups,
        COALESCE(COUNT(*) FILTER (WHERE event_type = 'converted'), 0)::int AS conversions
      FROM referral_events WHERE partner_id = $1
    `, [partner.id]);

    const [activeSubs] = await this.dataSource.query(`
      SELECT COUNT(DISTINCT re.user_id)::int AS count
      FROM referral_events re
      JOIN users u ON u.auth_provider_id = re.user_id
      JOIN business_users bu ON bu.user_id = u.id
      JOIN subscriptions s ON s.business_id = bu.business_id
      WHERE re.partner_id = $1
        AND re.event_type = 'converted'
        AND s.status IN ('active', 'past_due')
    `, [partner.id]);

    const [commSummary] = await this.dataSource.query(`
      SELECT
        COALESCE(SUM(commission_amount) FILTER (WHERE status <> 'voided'), 0)::numeric AS total_earned,
        COALESCE(SUM(commission_amount) FILTER (WHERE status = 'accrued'), 0)::numeric AS current_balance,
        COALESCE(SUM(commission_amount) FILTER (WHERE status = 'accrued' AND hold_until > now()), 0)::numeric AS held,
        COALESCE(SUM(commission_amount) FILTER (WHERE status = 'accrued' AND hold_until <= now()), 0)::numeric AS payable,
        COALESCE(SUM(commission_amount) FILTER (WHERE status = 'paid'), 0)::numeric AS total_paid
      FROM referral_commissions WHERE partner_id = $1
    `, [partner.id]);

    const referrals = await this.dataSource.query(`
      SELECT
        re.user_id,
        re.created_at AS signup_date,
        s.status AS subscription_status,
        s.plan,
        COALESCE(cm.total_commission, 0)::numeric AS commission_earned
      FROM referral_events re
      LEFT JOIN users u ON u.auth_provider_id = re.user_id
      LEFT JOIN business_users bu ON bu.user_id = u.id
      LEFT JOIN subscriptions s ON s.business_id = bu.business_id
      LEFT JOIN (
        SELECT re2.user_id, SUM(rc.commission_amount) AS total_commission
        FROM referral_events re2
        JOIN referral_commissions rc ON rc.referral_event_id = re2.id AND rc.status <> 'voided'
        WHERE re2.event_type = 'converted' AND re2.partner_id = $1
        GROUP BY re2.user_id
      ) cm ON cm.user_id = re.user_id
      WHERE re.partner_id = $1 AND re.event_type = 'signup'
      ORDER BY re.created_at DESC
    `, [partner.id]);

    const commissions = await this.dataSource.query(`
      SELECT id, period_start, period_end, mrr_amount, commission_amount, paid_at, created_at, hold_until, note,
        CASE WHEN status = 'accrued' AND payout_batch_id IS NOT NULL THEN 'in payout'
             WHEN status = 'accrued' AND hold_until > now() THEN 'on hold'
             WHEN status = 'accrued' THEN 'payable'
             ELSE status::text END AS status
      FROM referral_commissions
      WHERE partner_id = $1
      ORDER BY created_at DESC
      LIMIT 500
    `, [partner.id]);

    return {
      partner: {
        name: partner.name,
        referral_code: partner.referral_code,
        type: partner.type,
      },
      summary: {
        clicks: summary.clicks,
        signups: summary.signups,
        conversions: summary.conversions,
        active_subscribers: activeSubs.count,
      },
      commission: {
        total_earned: parseFloat(commSummary.total_earned),
        current_balance: parseFloat(commSummary.current_balance),
        held: parseFloat(commSummary.held),
        payable: parseFloat(commSummary.payable),
        total_paid: parseFloat(commSummary.total_paid),
      },
      referrals,
      commissions,
    };
  }

  // ── Activity Log ────────────────────────────────────────────────────

  /** List referral events with partner name, filterable by partner and event type (FR-47). */
  async listEvents(partnerId?: string, eventType?: string) {
    let query = `
      SELECT re.*, rp.name AS partner_name, rp.referral_code
      FROM referral_events re
      JOIN referral_partners rp ON rp.id = re.partner_id`;
    const conditions: string[] = [];
    const params: string[] = [];
    if (partnerId) { params.push(partnerId); conditions.push(`re.partner_id = $${params.length}`); }
    if (eventType) { params.push(eventType); conditions.push(`re.event_type = $${params.length}`); }
    if (conditions.length) query += ` WHERE ` + conditions.join(' AND ');
    query += ` ORDER BY re.created_at DESC LIMIT 200`;
    return this.dataSource.query(query, params);
  }

  /** Send the partner dashboard magic link via email (FR-42, FR-45). */
  async sendDashboardLink(partnerId: string): Promise<{ sent: boolean; url: string }> {
    const partner = await this.partnerRepo.findOne({ where: { id: partnerId } });
    if (!partner) throw new NotFoundException('Partner not found');
    const url = partnerDashboardUrl(partner.email);
    const r = await this.mailer.send('partner_dashboard_link', partner.email, { name: partner.name, dashboardUrl: url }, { trigger: 'referrals:dashboard_link' });
    return { sent: r.status === 'sent', url };
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  slugify(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
  }
}
