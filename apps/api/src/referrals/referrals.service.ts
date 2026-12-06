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
import { generatePartnerToken } from './partner-dashboard.helper';
import { Resend } from 'resend';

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
  ) {}

  // ── Partner CRUD ──────────────────────────────────────────────────────

  async listPartners() {
    return this.dataSource.query(`
      SELECT
        rp.*,
        COALESCE(ev.click_count, 0)::int       AS click_count,
        COALESCE(ev.signup_count, 0)::int       AS signup_count,
        COALESCE(ev.conversion_count, 0)::int   AS conversion_count,
        COALESCE(cm.total_earned, 0)::numeric   AS total_earned
      FROM referral_partners rp
      LEFT JOIN (
        SELECT partner_id,
          COUNT(*) FILTER (WHERE event_type = 'click')     AS click_count,
          COUNT(*) FILTER (WHERE event_type = 'signup')    AS signup_count,
          COUNT(*) FILTER (WHERE event_type = 'converted') AS conversion_count
        FROM referral_events GROUP BY partner_id
      ) ev ON ev.partner_id = rp.id
      LEFT JOIN (
        SELECT partner_id, SUM(commission_amount) AS total_earned
        FROM referral_commissions GROUP BY partner_id
      ) cm ON cm.partner_id = rp.id
      ORDER BY rp.created_at DESC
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
          SUM(commission_amount) AS total_earned,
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
  }) {
    const code = dto.referral_code?.trim().toLowerCase() || this.slugify(dto.name);
    if (code.length < 3 || code.length > 50)
      throw new BadRequestException('Referral code must be between 3 and 50 characters');
    if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(code) && code.length > 2)
      throw new BadRequestException('Referral code must be URL-safe lowercase. Cannot start or end with a hyphen.');
    const existing = await this.partnerRepo.findOne({ where: { referral_code: code } });
    if (existing) throw new ConflictException(`Referral code "${code}" is already taken`);
    return this.partnerRepo.save(this.partnerRepo.create({
      name: dto.name.trim(), type: dto.type, email: dto.email.trim().toLowerCase(),
      referral_code: code, commission_type: dto.commission_type ?? 'percentage',
      commission_value: dto.commission_value ?? 0, notes: dto.notes?.trim() || null, is_active: true,
    }));
  }

  async updatePartner(id: string, dto: {
    commission_type?: 'percentage' | 'flat'; commission_value?: number;
    is_active?: boolean; notes?: string; email?: string;
  }) {
    const partner = await this.partnerRepo.findOne({ where: { id } });
    if (!partner) throw new NotFoundException('Partner not found');
    if (dto.commission_type !== undefined) partner.commission_type = dto.commission_type;
    if (dto.commission_value !== undefined) partner.commission_value = dto.commission_value;
    if (dto.is_active !== undefined) partner.is_active = dto.is_active;
    if (dto.notes !== undefined) partner.notes = dto.notes?.trim() || null;
    if (dto.email !== undefined) partner.email = dto.email.trim().toLowerCase();
    return this.partnerRepo.save(partner);
  }

  // ── Referral Attribution ──────────────────────────────────────────────

  async trackClick(referralCode: string, metadata?: Record<string, any>): Promise<{ tracked: boolean }> {
    const partner = await this.partnerRepo.findOne({ where: { referral_code: referralCode, is_active: true } });
    if (!partner) { this.logger.warn('Click for unknown/inactive code: ' + referralCode); return { tracked: false }; }
    await this.eventRepo.save(this.eventRepo.create({
      partner_id: partner.id, event_type: 'click', user_id: null, metadata: metadata ?? null,
    }));
    this.logger.log('Referral click — partner: ' + partner.name);
    return { tracked: true };
  }

  async attributeSignup(userId: string, referralCode: string): Promise<{ attributed: boolean; reason?: string }> {
    const existing = await this.eventRepo.findOne({ where: { user_id: userId, event_type: 'signup' } });
    if (existing) return { attributed: false, reason: 'already_attributed' };
    const partner = await this.partnerRepo.findOne({ where: { referral_code: referralCode, is_active: true } });
    if (!partner) return { attributed: false, reason: 'invalid_code' };
    await this.eventRepo.save(this.eventRepo.create({ partner_id: partner.id, event_type: 'signup', user_id: userId }));
    this.logger.log('Referral signup — user: ' + userId + ' partner: ' + partner.name);
    return { attributed: true };
  }

  // ── Commission Engine ─────────────────────────────────────────────────

  /**
   * Called from billing webhook on invoice.payment_succeeded.
   * FR-31: calculate commission per successful payment.
   * FR-32: percentage = mrr * rate/100, flat = commission_value per period.
   * FR-33: only while partner is active AND subscriber is paid.
   */
  async processPaymentCommission(
    businessId: string,
    monthlyAmountCents: number,
    periodStart: Date,
    periodEnd: Date,
  ): Promise<void> {
    // Find clerk user IDs for this business
    const userRows: { clerk_user_id: string }[] = await this.dataSource.query(
      `SELECT clerk_user_id FROM business_users WHERE business_id = $1`, [businessId],
    );
    if (!userRows.length) return;
    const userIds = userRows.map((r) => r.clerk_user_id);

    // Find referral signup event for any of these users
    const signupRows: { id: string; partner_id: string; user_id: string }[] =
      await this.dataSource.query(
        `SELECT id, partner_id, user_id FROM referral_events
         WHERE user_id = ANY($1) AND event_type = 'signup' LIMIT 1`, [userIds],
      );
    if (!signupRows.length) return;
    const signupEvent = signupRows[0];

    // Check partner is active
    const partner = await this.partnerRepo.findOne({ where: { id: signupEvent.partner_id } });
    if (!partner || !partner.is_active) return;

    // Ensure converted event exists (first payment = conversion)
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

    // Duplicate check for this billing period
    const pStart = periodStart.toISOString().split('T')[0];
    const pEnd = periodEnd.toISOString().split('T')[0];
    const dupRows: { id: string }[] = await this.dataSource.query(
      `SELECT id FROM referral_commissions
       WHERE partner_id = $1 AND referral_event_id = $2 AND period_start = $3 AND period_end = $4`,
      [partner.id, convertedEvent.id, pStart, pEnd],
    );
    if (dupRows.length) return;

    // Calculate commission
    const mrrDollars = monthlyAmountCents / 100;
    const rate = parseFloat(String(partner.commission_value));
    const commissionAmount = partner.commission_type === 'percentage'
      ? Math.round(mrrDollars * rate) / 100
      : rate;

    // Save
    await this.commissionRepo.save(this.commissionRepo.create({
      partner_id: partner.id, referral_event_id: convertedEvent.id,
      period_start: pStart, period_end: pEnd,
      mrr_amount: mrrDollars, commission_amount: commissionAmount, status: 'accrued',
    }));

    this.logger.log(
      'Commission accrued — partner: ' + partner.name +
      ' MRR: $' + mrrDollars.toFixed(2) + ' commission: $' + commissionAmount.toFixed(2),
    );
  }

  /** List commissions, optionally filtered by partner (FR-35). */
  async listCommissions(partnerId?: string) {
    let query = `
      SELECT rc.*, rp.name AS partner_name, rp.referral_code
      FROM referral_commissions rc
      JOIN referral_partners rp ON rp.id = rc.partner_id`;
    const params: string[] = [];
    if (partnerId) { query += ` WHERE rc.partner_id = $1`; params.push(partnerId); }
    query += ` ORDER BY rc.created_at DESC`;
    return this.dataSource.query(query, params);
  }

  /** Bulk mark commissions as paid or voided (FR-34, FR-46). */
  async bulkUpdateCommissions(ids: string[], status: 'paid' | 'voided', paidAt?: string): Promise<{ updated: number }> {
    if (!ids.length) return { updated: 0 };
    const updateData: Record<string, any> = { status };
    if (status === 'paid') updateData.paid_at = paidAt ? new Date(paidAt) : new Date();
    const result = await this.commissionRepo.createQueryBuilder().update().set(updateData).where({ id: In(ids) }).execute();
    this.logger.log('Commissions bulk updated — count: ' + (result.affected ?? 0) + ' status: ' + status);
    return { updated: result.affected ?? 0 };
  }

  // ── Partner Dashboard ───────────────────────────────────────────────

  /** Generate a signed magic-link URL for a partner's dashboard. */
  async generateDashboardLink(partnerId: string): Promise<{ url: string }> {
    const partner = await this.partnerRepo.findOne({ where: { id: partnerId } });
    if (!partner) throw new NotFoundException('Partner not found');
    const token = generatePartnerToken(partner.email);
    const frontendUrl = process.env.FRONTEND_URL || 'https://gettempo.ca';
    return { url: `${frontendUrl}/partner-dashboard?token=${encodeURIComponent(token)}` };
  }

  /** Fetch all dashboard data for a partner by email (FR-38 to FR-41). */
  async getPartnerDashboardData(email: string) {
    const partner = await this.partnerRepo.findOne({ where: { email: email.toLowerCase().trim() } });
    if (!partner) throw new NotFoundException('Partner not found');

    // Summary counts
    const [summary] = await this.dataSource.query(`
      SELECT
        COALESCE(COUNT(*) FILTER (WHERE event_type = 'click'), 0)::int AS clicks,
        COALESCE(COUNT(*) FILTER (WHERE event_type = 'signup'), 0)::int AS signups,
        COALESCE(COUNT(*) FILTER (WHERE event_type = 'converted'), 0)::int AS conversions
      FROM referral_events WHERE partner_id = $1
    `, [partner.id]);

    // Active subscribers: converted users whose subscription is active/trialing
    const [activeSubs] = await this.dataSource.query(`
      SELECT COUNT(DISTINCT re.user_id)::int AS count
      FROM referral_events re
      JOIN business_users bu ON bu.clerk_user_id = re.user_id
      JOIN subscriptions s ON s.business_id = bu.business_id
      WHERE re.partner_id = $1
        AND re.event_type = 'converted'
        AND s.status IN ('active', 'past_due')
    `, [partner.id]);

    // Commission summary
    const [commSummary] = await this.dataSource.query(`
      SELECT
        COALESCE(SUM(commission_amount), 0)::numeric AS total_earned,
        COALESCE(SUM(commission_amount) FILTER (WHERE status = 'accrued'), 0)::numeric AS current_balance,
        COALESCE(SUM(commission_amount) FILTER (WHERE status = 'paid'), 0)::numeric AS total_paid
      FROM referral_commissions WHERE partner_id = $1
    `, [partner.id]);

    // Referral activity: each referred user
    const referrals = await this.dataSource.query(`
      SELECT
        re.user_id,
        re.created_at AS signup_date,
        s.status AS subscription_status,
        s.plan,
        COALESCE(cm.total_commission, 0)::numeric AS commission_earned
      FROM referral_events re
      LEFT JOIN business_users bu ON bu.clerk_user_id = re.user_id
      LEFT JOIN subscriptions s ON s.business_id = bu.business_id
      LEFT JOIN (
        SELECT re2.user_id, SUM(rc.commission_amount) AS total_commission
        FROM referral_events re2
        JOIN referral_commissions rc ON rc.referral_event_id = re2.id
        WHERE re2.event_type = 'converted'
        GROUP BY re2.user_id
      ) cm ON cm.user_id = re.user_id
      WHERE re.partner_id = $1 AND re.event_type = 'signup'
      ORDER BY re.created_at DESC
    `, [partner.id]);

    // Commission line items
    const commissions = await this.dataSource.query(`
      SELECT id, period_start, period_end, mrr_amount, commission_amount, status, paid_at, created_at
      FROM referral_commissions
      WHERE partner_id = $1
      ORDER BY created_at DESC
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

    const token = generatePartnerToken(partner.email);
    const frontendUrl = process.env.FRONTEND_URL || 'https://gettempo.ca';
    const url = `${frontendUrl}/partner-dashboard?token=${encodeURIComponent(token)}`;

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      this.logger.warn('RESEND_API_KEY not set — skipping dashboard link email');
      return { sent: false, url };
    }

    try {
      const resend = new Resend(apiKey);
      await resend.emails.send({
        from: 'Tempo Books <admin@gettempo.ca>',
        to: [partner.email],
        subject: 'Your Tempo Books Partner Dashboard',
        html: `
<!DOCTYPE html>
<html><body style="font-family:Arial,sans-serif;margin:0;padding:0;background:#f9fafb;">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:40px auto;">
  <tr><td style="padding:32px 40px;background:#ffffff;border-radius:12px;border:1px solid #e5e7eb;">
    <div style="text-align:center;margin-bottom:24px;">
      <div style="display:inline-block;width:40px;height:40px;border-radius:10px;background:#0F6E56;line-height:40px;text-align:center;color:#fff;font-weight:bold;font-size:14px;">TB</div>
    </div>
    <h1 style="font-size:20px;color:#111;margin:0 0 8px;text-align:center;">Partner Dashboard Access</h1>
    <p style="font-size:14px;color:#6b7280;margin:0 0 24px;text-align:center;">Hi ${partner.name},<br/>Click below to view your referral dashboard.</p>
    <div style="text-align:center;margin-bottom:24px;">
      <a href="${url}" style="display:inline-block;padding:12px 32px;background:#0F6E56;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">Open Dashboard</a>
    </div>
    <p style="font-size:12px;color:#9ca3af;text-align:center;margin:0;">This link expires in 7 days. If you need a new one, contact your Tempo Books admin.</p>
  </td></tr>
  <tr><td style="padding:16px 0;text-align:center;">
    <p style="font-size:11px;color:#9ca3af;margin:0;">Tempo Books &middot; Ayende CX Inc. &middot; Toronto, ON</p>
  </td></tr>
</table>
</body></html>`,
      });
      this.logger.log('Dashboard link email sent → ' + partner.email);
      return { sent: true, url };
    } catch (err) {
      this.logger.error('Failed to send dashboard link email', err);
      return { sent: false, url };
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  private slugify(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
  }
}
