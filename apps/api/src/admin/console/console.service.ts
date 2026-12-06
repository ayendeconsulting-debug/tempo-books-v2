import { Injectable, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { DataSource, Repository } from 'typeorm';
import { AdminAuditLog } from '../../entities/admin-audit-log.entity';
import { ClerkAdminLookup } from './clerk-admin';
import { recentErrors } from './recent-errors';
import { OnboardingService } from '../../onboarding/onboarding.service';

/** Every BullMQ queue the API uses (System page). */
export const ADMIN_WATCHED_QUEUES = [
  'import-jobs',
  'smart-match-batch',
  'smart-match-ai',
  'plaid-sync',
  'ai-jobs',
  'billing-state',
  'team-access',
  'campaign-email',
  'lead-enrichment',
  'invoice-reminder',
  'recurring-transactions',
  'pdf-jobs',
  'receipt-exports',
];

const PLANS = ['basic', 'pro', 'business'];
const STATUSES = ['incomplete', 'active', 'past_due', 'read_only', 'cancelled'];
const STARTED_AT = new Date();

function page(n: unknown, def = 1) {
  const v = Number(n);
  return Number.isFinite(v) && v >= 1 ? Math.floor(v) : def;
}
function size(n: unknown, def = 25) {
  const v = Number(n);
  return Number.isFinite(v) && v >= 1 ? Math.min(Math.floor(v), 100) : def;
}

/**
 * Phase 40.7 — read models for the standalone admin console: customers,
 * billing, system health and the admin audit log. Everything here reads;
 * the only write paths stay in their own services (comp, resend invite).
 */
function stripeMode(): 'live' | 'test' {
  return (process.env.STRIPE_SECRET_KEY ?? '').startsWith('sk_live') ? 'live' : 'test';
}

@Injectable()
export class AdminConsoleService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly clerk: ClerkAdminLookup,
    private readonly moduleRef: ModuleRef,
    @InjectRepository(AdminAuditLog) private readonly auditRepo: Repository<AdminAuditLog>,
    private readonly onboarding: OnboardingService,
  ) {}

  // ── Customers: businesses ──────────────────────────────────────────────

  async listBusinesses(params: { q?: string; plan?: string; status?: string; page?: unknown; pageSize?: unknown }) {
    const p = page(params.page);
    const ps = size(params.pageSize);
    const where: string[] = ['b.deleted_at IS NULL'];
    const args: any[] = [];
    const q = params.q?.trim();
    if (q) {
      args.push(`%${q}%`, q);
      where.push(`(b.name ILIKE $${args.length - 1} OR s.customer_email ILIKE $${args.length - 1} OR b.clerk_org_id = $${args.length} OR b.id::text = $${args.length})`);
    }
    if (params.plan && PLANS.includes(params.plan)) {
      args.push(params.plan);
      where.push(`s.plan = $${args.length}`);
    }
    if (params.status === 'comp') {
      where.push(`s.is_comp = true`);
    } else if (params.status === 'none') {
      where.push(`s.id IS NULL`);
    } else if (params.status && STATUSES.includes(params.status)) {
      args.push(params.status);
      where.push(`s.status = $${args.length}`);
    }
    const whereSql = where.join(' AND ');

    const [{ total }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total FROM businesses b LEFT JOIN subscriptions s ON s.business_id = b.id WHERE ${whereSql}`,
      args,
    );
    const rows = await this.dataSource.query(
      `SELECT b.id, b.name, b.mode, b.clerk_org_id, b.created_at,
              s.plan, s.status, s.is_comp, s.comp_note, s.billing_cycle, s.monthly_amount_cents,
              s.customer_email, s.current_period_end, s.cancel_at_period_end,
              GREATEST(
                (SELECT MAX(r.created_at) FROM raw_transactions r WHERE r.business_id = b.id),
                (SELECT MAX(j.created_at) FROM journal_entries j WHERE j.business_id = b.id),
                (SELECT MAX(a.created_at) FROM audit_logs a WHERE a.business_id = b.id)
              ) AS last_active_at,
              (SELECT COUNT(*)::int FROM team_members t WHERE t.business_id = b.id AND t.status IN ('pending','active')) AS team_count
         FROM businesses b
         LEFT JOIN subscriptions s ON s.business_id = b.id
        WHERE ${whereSql}
        ORDER BY last_active_at DESC NULLS LAST, b.created_at DESC
        LIMIT ${ps} OFFSET ${(p - 1) * ps}`,
      args,
    );
    return { rows, total, page: p, pageSize: ps };
  }

  async getBusiness(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('Business not found');
    const [b] = await this.dataSource.query(
      `SELECT id, name, legal_name, mode, country, currency_code, fiscal_year_end, province_code,
              hst_registration_number, hst_reporting_frequency, clerk_org_id, settings, created_at, updated_at, deleted_at
         FROM businesses WHERE id = $1`,
      [id],
    );
    if (!b) throw new NotFoundException('Business not found');
    const [subscription] = await this.dataSource.query(
      `SELECT plan, status, billing_cycle, is_comp, comp_note, monthly_amount_cents, customer_email,
              current_period_end, cancel_at_period_end, scheduled_plan, scheduled_change_at,
              past_due_since, read_only_since, stripe_customer_id, stripe_subscription_id, created_at, updated_at
         FROM subscriptions WHERE business_id = $1`,
      [id],
    );
    const [counts] = await this.dataSource.query(
      `SELECT
         (SELECT COUNT(*)::int FROM accounts WHERE business_id = $1) AS accounts,
         (SELECT COUNT(*)::int FROM raw_transactions WHERE business_id = $1) AS transactions,
         (SELECT COUNT(*)::int FROM raw_transactions WHERE business_id = $1 AND status = 'pending') AS pending,
         (SELECT COUNT(*)::int FROM journal_entries WHERE business_id = $1) AS journal_entries,
         (SELECT COUNT(*)::int FROM plaid_items WHERE business_id = $1 AND is_deleted = false) AS bank_connections,
         (SELECT COUNT(*)::int FROM invoices WHERE business_id = $1) AS invoices`,
      [id],
    );
    const team = await this.dataSource.query(
      `SELECT id, email, role, status, invited_at, accepted_at, access_expires_at
         FROM team_members WHERE business_id = $1 ORDER BY created_at ASC`,
      [id],
    );
    const members = b.clerk_org_id ? await this.clerk.orgMembers(b.clerk_org_id) : [];
    const autopilot = (b.settings ?? {}).autopilot ?? null;
    // Phase 40.10: getting started checklist (real data only).
    const setup = await this.onboarding.progress(id).catch(() => null);
    return { business: b, subscription: subscription ?? null, counts, team, members, autopilot, setup, stripe_mode: stripeMode() };
  }

  // ── Customers: users ───────────────────────────────────────────────────

  async listUsers(params: { q?: string; page?: unknown; pageSize?: unknown }) {
    const p = page(params.page);
    const ps = size(params.pageSize);
    const { users, total } = await this.clerk.listUsers(params.q?.trim() || undefined, ps, (p - 1) * ps);
    return { rows: users, total, page: p, pageSize: ps, available: this.clerk.available };
  }

  async getUser(userId: string) {
    const user = await this.clerk.getUser(userId);
    if (!user) throw new NotFoundException('User not found');
    const memberships = await this.clerk.userMemberships(userId);
    const orgIds = memberships.map((m) => m.org_id).filter(Boolean);
    const businesses = orgIds.length
      ? await this.dataSource.query(
          `SELECT b.id, b.name, b.clerk_org_id, s.plan, s.status, s.is_comp
             FROM businesses b LEFT JOIN subscriptions s ON s.business_id = b.id
            WHERE b.clerk_org_id = ANY($1) AND b.deleted_at IS NULL`,
          [orgIds],
        )
      : [];
    return {
      user,
      memberships: memberships.map((m) => ({ ...m, business: businesses.find((x: any) => x.clerk_org_id === m.org_id) ?? null })),
    };
  }

  // ── Billing ────────────────────────────────────────────────────────────

  async listSubscriptions(params: { status?: string; plan?: string; q?: string; page?: unknown; pageSize?: unknown }) {
    const p = page(params.page);
    const ps = size(params.pageSize, 50);
    const where: string[] = ['b.deleted_at IS NULL'];
    const args: any[] = [];
    if (params.status === 'attention') where.push(`s.status IN ('past_due','read_only')`);
    else if (params.status === 'comp') where.push(`s.is_comp = true`);
    else if (params.status && STATUSES.includes(params.status)) {
      args.push(params.status);
      where.push(`s.status = $${args.length}`);
    }
    if (params.plan && PLANS.includes(params.plan)) {
      args.push(params.plan);
      where.push(`s.plan = $${args.length}`);
    }
    if (params.q?.trim()) {
      args.push(`%${params.q.trim()}%`);
      where.push(`(b.name ILIKE $${args.length} OR s.customer_email ILIKE $${args.length})`);
    }
    const whereSql = where.join(' AND ');
    const [{ total }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total FROM subscriptions s JOIN businesses b ON b.id = s.business_id WHERE ${whereSql}`,
      args,
    );
    const rows = await this.dataSource.query(
      `SELECT s.business_id, b.name, s.plan, s.status, s.billing_cycle, s.is_comp, s.comp_note,
              s.monthly_amount_cents, s.customer_email, s.current_period_end, s.cancel_at_period_end,
              s.scheduled_plan, s.scheduled_change_at, s.past_due_since, s.read_only_since,
              s.stripe_customer_id, s.stripe_subscription_id, s.created_at, s.updated_at
         FROM subscriptions s JOIN businesses b ON b.id = s.business_id
        WHERE ${whereSql}
        ORDER BY CASE s.status WHEN 'past_due' THEN 0 WHEN 'read_only' THEN 1 ELSE 2 END, s.updated_at DESC
        LIMIT ${ps} OFFSET ${(p - 1) * ps}`,
      args,
    );
    const summary = await this.dataSource.query(
      `SELECT s.status, s.is_comp, COUNT(*)::int AS count, COALESCE(SUM(s.monthly_amount_cents), 0)::int AS mrr_cents
         FROM subscriptions s JOIN businesses b ON b.id = s.business_id
        WHERE b.deleted_at IS NULL
        GROUP BY s.status, s.is_comp`,
    );
    return { rows, total, page: p, pageSize: ps, summary, stripe_mode: stripeMode() };
  }

  // ── System ─────────────────────────────────────────────────────────────

  async system() {
    const t0 = Date.now();
    let db: { ok: boolean; latency_ms: number | null; error?: string } = { ok: true, latency_ms: null };
    try {
      await this.dataSource.query('SELECT 1');
      db.latency_ms = Date.now() - t0;
    } catch (err) {
      db = { ok: false, latency_ms: null, error: (err as Error).message };
    }

    const queues = await Promise.all(
      ADMIN_WATCHED_QUEUES.map(async (name) => {
        try {
          const q = this.moduleRef.get<Queue>(getQueueToken(name), { strict: false });
          const [counts, paused] = await Promise.all([
            q.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed', 'paused'),
            q.isPaused(),
          ]);
          return { name, ok: true, paused, ...counts };
        } catch (err) {
          return { name, ok: false, error: (err as Error).message };
        }
      }),
    );
    const redisOk = queues.some((q) => q.ok);

    const [migration] = await this.dataSource
      .query(`SELECT name, timestamp FROM migrations ORDER BY timestamp DESC LIMIT 1`)
      .catch(() => [null]);

    return {
      version: {
        commit: process.env.RAILWAY_GIT_COMMIT_SHA ?? null,
        commit_message: process.env.RAILWAY_GIT_COMMIT_MESSAGE ?? null,
        branch: process.env.RAILWAY_GIT_BRANCH ?? null,
        deployment_id: process.env.RAILWAY_DEPLOYMENT_ID ?? null,
        environment: process.env.RAILWAY_ENVIRONMENT_NAME ?? process.env.NODE_ENV ?? 'local',
        started_at: STARTED_AT.toISOString(),
        uptime_s: Math.round(process.uptime()),
        node: process.version,
        latest_migration: migration?.name ?? null,
      },
      db,
      redis: { ok: redisOk },
      queues,
      errors: recentErrors(50),
    };
  }

  // ── Admin audit log ────────────────────────────────────────────────────

  async auditLog(params: { q?: string; page?: unknown; pageSize?: unknown }) {
    const p = page(params.page);
    const ps = size(params.pageSize, 50);
    const qb = this.auditRepo.createQueryBuilder('a').orderBy('a.created_at', 'DESC').skip((p - 1) * ps).take(ps);
    const q = params.q?.trim();
    if (q) qb.where('(a.action ILIKE :q OR a.path ILIKE :q OR a.target_id = :exact)', { q: `%${q}%`, exact: q });
    const [rows, total] = await qb.getManyAndCount();
    const emails = await this.clerk.emailsFor(rows.map((r) => r.admin_user_id));
    return {
      rows: rows.map((r) => ({ ...r, admin_email: emails[r.admin_user_id] ?? null })),
      total,
      page: p,
      pageSize: ps,
    };
  }
}
