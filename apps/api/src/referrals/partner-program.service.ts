import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource, In, Repository } from 'typeorm';
import { ReferralPartner } from '../entities/referral-partner.entity';
import { ReferralCommission } from '../entities/referral-commission.entity';
import { PayoutBatch } from '../entities/payout-batch.entity';
import { MailerService } from '../command-center/mailer.service';
import { GrowthBus } from '../growth/growth-bus';
import { ProgramSettingsService } from './program-settings.service';
import { ReferralsService } from './referrals.service';
import { DAY_MS, HOLD_DAYS, decideApplication, emailDomain, groupForPayout, monthKey, type PartnerApplication } from './referral-rules';
import { frontendUrl, money, partnerDashboardUrl } from './referral-stripe';

const MONTH = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const short = (d: Date | string) => new Date(d).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  // Neutralise spreadsheet formulas, quote everything.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/**
 * Phase 40.9 D — partner applications (public page, approved by rule or by
 * an admin) and monthly payout batches. A batch only records what is owed:
 * Ade approves it, sends the money himself (Stripe or Interac e-Transfer),
 * then marks it paid. Nothing in here moves money.
 */
@Injectable()
export class PartnerProgramService {
  private readonly logger = new Logger(PartnerProgramService.name);
  private readonly adminEmail: string;
  private readonly adminUrl: string;

  constructor(
    @InjectRepository(ReferralPartner) private readonly partners: Repository<ReferralPartner>,
    @InjectRepository(ReferralCommission) private readonly commissions: Repository<ReferralCommission>,
    @InjectRepository(PayoutBatch) private readonly batches: Repository<PayoutBatch>,
    private readonly dataSource: DataSource,
    private readonly mailer: MailerService,
    private readonly bus: GrowthBus,
    private readonly program: ProgramSettingsService,
    private readonly referrals: ReferralsService,
    config: ConfigService,
  ) {
    this.adminEmail = config.get<string>('ADMIN_EMAIL') ?? 'admin@gettempo.ca';
    this.adminUrl = (config.get<string>('ADMIN_URL') ?? 'https://admin.gettempo.ca').replace(/\/$/, '');
  }

  // ── Applications ────────────────────────────────────────────────────

  /** Public apply-to-partner form. The reply never says why, so it can't be gamed. */
  async apply(a: PartnerApplication): Promise<{ status: 'approved' | 'received' }> {
    const name = String(a.name ?? '').trim().slice(0, 120);
    const email = String(a.email ?? '').trim().toLowerCase().slice(0, 255);
    const audience = String(a.audience ?? '').trim().slice(0, 2000);
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Please enter your name and a valid email.');
    if (!audience) throw new BadRequestException('Tell us a little about who you would refer.');
    const payoutMethod = a.payout_method === 'stripe' ? 'stripe' : 'etransfer';
    const payoutEmail = String(a.payout_email ?? '').trim().toLowerCase() || email;

    const existing = await this.partners.findOne({ where: { email } });
    if (existing) {
      // Approved partners just get their dashboard link again; nothing else changes.
      if (existing.status === 'approved') void this.referrals.sendDashboardLink(existing.id).catch(() => undefined);
      return { status: 'received' };
    }

    const domain = emailDomain(email);
    const [recent, customer] = await Promise.all([
      this.dataSource.query(`SELECT COUNT(*)::int AS n FROM referral_partners WHERE applied_at > $1 AND split_part(email, '@', 2) = $2`, [new Date(Date.now() - DAY_MS), domain]),
      this.dataSource.query(`SELECT COUNT(*)::int AS n FROM users WHERE lower(email) = $1`, [email]),
    ]) as [{ n: number }[], { n: number }[]];
    const settings = await this.program.get();
    const decision = decideApplication({ ...a, email, audience }, {
      autoApprove: settings.auto_approve, recentFromDomain: Number(recent[0]?.n ?? 0), existingCustomerEmail: Number(customer[0]?.n ?? 0) > 0,
    });
    if (decision.decision === 'reject' && a.hp?.trim()) return { status: 'received' }; // bot: keep nothing

    const code = await this.uniqueCode(a.company?.trim() || name);
    const type = (['accountant', 'community', 'user', 'bank'] as const).includes(a.type as never) ? a.type! : 'accountant';
    const partner = await this.partners.save(this.partners.create({
      name, email, type, referral_code: code, company: a.company?.trim().slice(0, 255) || null, website: a.website?.trim().slice(0, 255) || null,
      audience, commission_type: settings.default_commission_type, commission_value: settings.default_commission_value,
      is_active: false, status: decision.decision === 'reject' ? 'rejected' : 'pending', applied_at: new Date(),
      decision_reason: decision.reasons.join('; '), payout_method: payoutMethod, payout_email: payoutEmail,
      notes: a.marketing_consent ? 'Opted in to partner news on the application form' : null,
    }));
    if (decision.decision === 'reject') {
      await this.partners.update(partner.id, { decided_at: new Date(), decided_by: 'rule' });
    }

    const label = decision.decision === 'approve' ? 'Approved by rule' : decision.decision === 'reject' ? `Rejected by rule: ${decision.reasons.join(', ')}` : `Needs review: ${decision.reasons.join(', ')}`;
    void this.mailer.send('admin_partner_application', this.adminEmail, {
      name, email, company: partner.company ?? undefined, audience, decision: label, adminUrl: `${this.adminUrl}/growth/referrals`,
    }, { trigger: 'referrals:application' }).catch(() => undefined);

    if (decision.decision === 'approve') {
      await this.approve(partner.id, 'rule', { marketingConsent: !!a.marketing_consent, reason: 'passed every check' });
      return { status: 'approved' };
    }
    return { status: 'received' };
  }

  private async uniqueCode(base: string): Promise<string> {
    const root = this.referrals.slugify(base).slice(0, 40) || 'partner';
    const padded = root.length < 3 ? `${root}-partner` : root;
    if (await this.referrals.codeIsFree(padded)) return padded;
    for (let i = 2; i < 50; i++) {
      const c = `${padded}-${i}`;
      if (await this.referrals.codeIsFree(c)) return c;
    }
    return `${padded}-${Date.now().toString(36)}`;
  }

  /** Approve (by rule or admin): link goes live, welcome email, partner onboarding journey. */
  async approve(id: string, actor: string, opts: { marketingConsent?: boolean; reason?: string } = {}): Promise<ReferralPartner> {
    const partner = await this.partners.findOne({ where: { id } });
    if (!partner) throw new NotFoundException('Partner not found');
    if (partner.status === 'approved' && partner.is_active) return partner;
    partner.status = 'approved';
    partner.is_active = true;
    partner.decided_at = new Date();
    partner.decided_by = actor;
    partner.decision_reason = opts.reason ?? (actor === 'rule' ? 'passed every check' : 'approved by an admin');
    await this.partners.save(partner);

    const label = partner.commission_type === 'percentage' ? `${Number(partner.commission_value)}% of every payment` : `${money(partner.commission_value)} a month per customer`;
    const first = partner.name.split(' ')[0] || partner.name;
    void this.mailer.send('partner_welcome', partner.email, {
      name: first, referralUrl: `${frontendUrl()}/sign-up?ref=${partner.referral_code}`, code: partner.referral_code.toUpperCase(),
      commissionLabel: label, holdDays: HOLD_DAYS, dashboardUrl: partnerDashboardUrl(partner.email),
    }, { trigger: 'referrals:approved' }).catch(() => undefined);
    this.bus.emit('partner.approved', {
      email: partner.email, first_name: first, company: partner.company, partner_id: partner.id,
      consent: opts.marketingConsent || /opted in/i.test(partner.notes ?? '') ? 'express' : undefined,
      consent_source: 'partner application', source: 'partner_application',
    });
    this.logger.log(`Partner approved (${actor}): ${partner.referral_code}`);
    return partner;
  }

  async reject(id: string, actor: string, reason?: string): Promise<ReferralPartner> {
    const partner = await this.partners.findOne({ where: { id } });
    if (!partner) throw new NotFoundException('Partner not found');
    partner.status = 'rejected';
    partner.is_active = false;
    partner.decided_at = new Date();
    partner.decided_by = actor;
    partner.decision_reason = reason?.trim() || 'rejected by an admin';
    return this.partners.save(partner);
  }

  /** Fraud review done: release the payout hold. */
  async clearReview(id: string, actor: string): Promise<ReferralPartner> {
    const partner = await this.partners.findOne({ where: { id } });
    if (!partner) throw new NotFoundException('Partner not found');
    partner.review_hold = false;
    partner.fraud_flags = [...(partner.fraud_flags ?? []), { at: new Date().toISOString(), reason: `review cleared by ${actor}` }].slice(-20);
    return this.partners.save(partner);
  }

  async holdForReview(id: string, actor: string, reason?: string): Promise<ReferralPartner> {
    const partner = await this.partners.findOne({ where: { id } });
    if (!partner) throw new NotFoundException('Partner not found');
    await this.referrals.flagPartner(partner, `${reason?.trim() || 'held for review'} (${actor})`, true);
    return partner;
  }

  // ── Payout batches ──────────────────────────────────────────────────

  /**
   * Build this month's draft batch: every commission past its hold, not
   * already batched, for approved partners not on review hold. Partners
   * whose net is zero or less carry over.
   */
  async buildBatch(actor: string, now = new Date()): Promise<{ batch: PayoutBatch | null; message: string }> {
    const month = monthKey(now);
    const exists = await this.dataSource.query(`SELECT id FROM partner_payout_batches WHERE month = $1 AND status <> 'cancelled' LIMIT 1`, [month]);
    if (exists.length) throw new ConflictException(`There is already a payout batch for ${MONTH(month)}. Cancel it first to rebuild.`);

    const lines: { id: string; partner_id: string; amount: string }[] = await this.dataSource.query(`
      SELECT rc.id, rc.partner_id, rc.commission_amount AS amount
        FROM referral_commissions rc
        JOIN referral_partners rp ON rp.id = rc.partner_id
       WHERE rc.status = 'accrued' AND rc.payout_batch_id IS NULL AND rc.hold_until <= $1
         AND rp.status = 'approved' AND rp.review_hold = false`, [now]);
    const grouped = groupForPayout(lines.map((l) => ({ id: l.id, partner_id: l.partner_id, amount: Number(l.amount) })));
    if (!grouped.partners.length) return { batch: null, message: 'Nothing is ready to pay yet (commission waits 30 days after each payment).' };

    const batch = await this.dataSource.transaction(async (m) => {
      const b = await m.save(PayoutBatch, m.create(PayoutBatch, {
        month, status: 'draft', total: grouped.total, partner_count: grouped.partners.length,
        line_count: grouped.partners.reduce((a, g) => a + g.ids.length, 0), created_by: actor,
      }));
      const ids = grouped.partners.flatMap((g) => g.ids);
      for (let i = 0; i < ids.length; i += 500) {
        await m.update(ReferralCommission, { id: In(ids.slice(i, i + 500)) }, { payout_batch_id: b.id });
      }
      return b;
    });
    this.logger.log(`Payout batch ${MONTH(month)} drafted: ${money(grouped.total)} for ${grouped.partners.length} partner(s)`);
    return { batch, message: `Draft batch for ${MONTH(month)}: ${money(grouped.total)} to ${grouped.partners.length} partner${grouped.partners.length === 1 ? '' : 's'}.` };
  }

  listBatches() {
    return this.batches.find({ order: { created_at: 'DESC' }, take: 36 });
  }

  /** One batch: a line per partner with how to pay them. */
  async batch(id: string) {
    const batch = await this.batches.findOne({ where: { id } });
    if (!batch) throw new NotFoundException('Batch not found');
    const partners = await this.dataSource.query(`
      SELECT rp.id AS partner_id, rp.name, rp.email, rp.company, rp.referral_code, rp.payout_method, rp.payout_email,
             SUM(rc.commission_amount)::numeric AS total, COUNT(*)::int AS lines,
             SUM(CASE WHEN rc.commission_amount < 0 THEN rc.commission_amount ELSE 0 END)::numeric AS clawbacks
        FROM referral_commissions rc
        JOIN referral_partners rp ON rp.id = rc.partner_id
       WHERE rc.payout_batch_id = $1
       GROUP BY rp.id
       ORDER BY total DESC`, [id]);
    return { batch, partners };
  }

  async approveBatch(id: string, actor: string): Promise<PayoutBatch> {
    const batch = await this.batches.findOne({ where: { id } });
    if (!batch) throw new NotFoundException('Batch not found');
    if (batch.status !== 'draft') throw new BadRequestException(`This batch is ${batch.status}, not a draft.`);
    batch.status = 'approved';
    batch.approved_at = new Date();
    batch.approved_by = actor;
    await this.batches.save(batch);
    void this.sendStatements(batch).catch((err) => this.logger.error(`Statements failed: ${(err as Error).message}`));
    return batch;
  }

  /** Ade has sent the money himself: record it. */
  async markPaid(id: string, actor: string, note?: string): Promise<PayoutBatch> {
    const batch = await this.batches.findOne({ where: { id } });
    if (!batch) throw new NotFoundException('Batch not found');
    if (batch.status !== 'approved') throw new BadRequestException('Approve the batch before marking it paid.');
    const now = new Date();
    await this.dataSource.transaction(async (m) => {
      await m.update(ReferralCommission, { payout_batch_id: id, status: 'accrued' }, { status: 'paid', paid_at: now });
      await m.update(PayoutBatch, { id }, { status: 'paid', paid_at: now, paid_by: actor, paid_note: note?.trim() || null });
    });
    return { ...batch, status: 'paid', paid_at: now, paid_by: actor, paid_note: note?.trim() || null };
  }

  /** Release every line back to "payable" so a new batch can pick it up. */
  async cancelBatch(id: string): Promise<PayoutBatch> {
    const batch = await this.batches.findOne({ where: { id } });
    if (!batch) throw new NotFoundException('Batch not found');
    if (batch.status === 'paid') throw new BadRequestException('A paid batch cannot be cancelled.');
    await this.dataSource.transaction(async (m) => {
      await m.update(ReferralCommission, { payout_batch_id: id, status: 'accrued' }, { payout_batch_id: null });
      await m.update(PayoutBatch, { id }, { status: 'cancelled', cancelled_at: new Date() });
    });
    return { ...batch, status: 'cancelled' };
  }

  /** CSV for paying by hand (one row per partner). */
  async batchCsv(id: string): Promise<{ filename: string; csv: string }> {
    const { batch, partners } = await this.batch(id);
    const head = ['Partner', 'Company', 'Email', 'Code', 'Pay by', 'Pay to', 'Amount (CAD)', 'Lines'];
    const rows = partners.map((p: any) => [p.name, p.company, p.email, p.referral_code, p.payout_method === 'stripe' ? 'Stripe' : 'Interac e-Transfer', p.payout_email || p.email, Number(p.total).toFixed(2), p.lines]);
    const csv = [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
    return { filename: `tempo-partner-payout-${batch.month.slice(0, 7)}.csv`, csv };
  }

  /** Monthly statement to every partner in the batch. */
  private async sendStatements(batch: PayoutBatch): Promise<void> {
    const { partners } = await this.batch(batch.id);
    const monthStart = new Date(`${batch.month}T00:00:00Z`);
    const prevStart = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() - 1, 1));
    for (const p of partners) {
      const [sums] = await this.dataSource.query(`
        SELECT COALESCE(SUM(commission_amount) FILTER (WHERE created_at >= $2 AND created_at < $3 AND commission_amount > 0 AND status <> 'voided'), 0)::numeric AS earned,
               COALESCE(SUM(commission_amount) FILTER (WHERE status = 'accrued' AND payout_batch_id IS NULL AND hold_until > now()), 0)::numeric AS held
          FROM referral_commissions WHERE partner_id = $1`, [p.partner_id, prevStart, monthStart]);
      const lines: { mrr_amount: string; commission_amount: string; created_at: Date; payout_batch_id: string | null; note: string | null }[] = await this.dataSource.query(`
        SELECT mrr_amount, commission_amount, created_at, payout_batch_id, note FROM referral_commissions
         WHERE partner_id = $1 AND status = 'accrued' AND (payout_batch_id = $2 OR (payout_batch_id IS NULL AND hold_until > now()))
         ORDER BY created_at DESC LIMIT 25`, [p.partner_id, batch.id]);
      void this.mailer.send('partner_monthly_statement', p.email, {
        name: String(p.name).split(' ')[0] || p.name, monthLabel: MONTH(batch.month),
        earned: money(sums.earned), held: money(sums.held), payable: money(p.total),
        rows: lines.map((l) => ({
          label: Number(l.commission_amount) < 0 ? (l.note ?? 'Refund adjustment') : `Payment of ${money(l.mrr_amount)}`,
          date: short(l.created_at), amount: money(l.commission_amount), status: l.payout_batch_id ? 'In this payout' : 'On hold',
        })),
        dashboardUrl: partnerDashboardUrl(p.email),
      }, { trigger: 'referrals:statement' }).catch(() => undefined);
    }
    this.logger.log(`Statements sent for ${MONTH(batch.month)}: ${partners.length}`);
  }

  /** Daily job: on the 1st, draft the month's batch (never approved automatically). */
  async monthly(now = new Date()): Promise<void> {
    if (now.getUTCDate() !== 1) return;
    try {
      const r = await this.buildBatch('schedule', now);
      this.logger.log(r.message);
    } catch (err) {
      if (!(err instanceof ConflictException)) this.logger.error(`Monthly batch failed: ${(err as Error).message}`);
    }
  }
}
