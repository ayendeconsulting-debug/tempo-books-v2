import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Not, IsNull, Repository } from 'typeorm';
import { Plan, lowestPlanWith } from '@tempo/core';
import { TeamMember, TeamRole } from '../entities/team-member.entity';
import { Business } from '../entities/business.entity';
import { Subscription } from '../entities/subscription.entity';
import { AuditLog } from '../entities/audit-log.entity';
import { CLERK_TEAM_API, ClerkTeamApi } from './clerk-team.gateway';
import { CLERK_ROLE, SEAT_STATUSES, checkSeat, normaliseEmail, seatCap } from './team-rules';

export interface InviteInput {
  email: string;
  role: TeamRole;
  access_expires_at?: string | null;
}

export interface TeamView {
  plan: Plan | null;
  /** The person asking may invite and remove people (owner only). */
  can_manage: boolean;
  seats: Record<TeamRole, { used: number; cap: number }>;
  members: TeamMemberView[];
}

export interface TeamMemberView {
  id: string;
  email: string;
  role: TeamRole;
  status: string;
  access_expires_at: Date | null;
  invited_at: Date | null;
  accepted_at: Date | null;
}

/**
 * "Invite your accountant" (Phase 40.3). Owner-initiated only.
 * Caps count individual people, from PLAN_LIMITS in @tempo/core.
 */
@Injectable()
export class TeamService {
  private readonly logger = new Logger(TeamService.name);

  constructor(
    @InjectRepository(TeamMember) private readonly teamRepo: Repository<TeamMember>,
    @InjectRepository(Business) private readonly businessRepo: Repository<Business>,
    @InjectRepository(Subscription) private readonly subscriptionRepo: Repository<Subscription>,
    @InjectRepository(AuditLog) private readonly auditRepo: Repository<AuditLog>,
    @Inject(CLERK_TEAM_API) private readonly clerk: ClerkTeamApi,
  ) {}

  // ── Reads ───────────────────────────────────────────────────────────────

  async list(businessId: string, actor?: { userId: string; role?: string | null }): Promise<TeamView> {
    await this.syncPending(businessId);
    const plan = await this.planFor(businessId);
    const rows = await this.teamRepo.find({
      where: { business_id: businessId, status: In(SEAT_STATUSES) },
      order: { created_at: 'ASC' },
    });
    const used = (role: TeamRole) => rows.filter((r) => r.role === role).length;
    const canManage = !!actor && (actor.role ?? '').includes('admin') && !(await this.isInvitedMember(businessId, actor.userId));
    return {
      plan,
      can_manage: canManage,
      seats: {
        accountant: { used: used('accountant'), cap: seatCap(plan, 'accountant') },
        viewer: { used: used('viewer'), cap: seatCap(plan, 'viewer') },
      },
      members: rows.map((r) => this.view(r)),
    };
  }

  // ── Owner actions ───────────────────────────────────────────────────────

  async invite(businessId: string, actorId: string, input: InviteInput): Promise<TeamMemberView> {
    await this.assertOwner(businessId, actorId);
    const email = normaliseEmail(input.email);
    if (!['accountant', 'viewer'].includes(input.role)) throw new BadRequestException('Role must be accountant or viewer.');
    const expiresAt = this.parseExpiry(input.access_expires_at);

    const plan = await this.planFor(businessId);
    const used = await this.teamRepo.count({
      where: { business_id: businessId, role: input.role, status: In(SEAT_STATUSES) },
    });
    const seat = checkSeat(plan, input.role, used);
    if (seat.ok === false) {
      if (seat.reason === 'upgrade') {
        throw new ForbiddenException({
          statusCode: HttpStatus.FORBIDDEN,
          error: 'PlanFeatureRequired',
          upgrade_to: input.role === 'accountant' ? lowestPlanWith('ledger') : 'business',
          message: seat.message,
        });
      }
      throw new ConflictException({ statusCode: HttpStatus.CONFLICT, error: 'SeatLimit', message: seat.message });
    }

    const dupe = await this.teamRepo.findOne({
      where: { business_id: businessId, email, status: In(SEAT_STATUSES) },
    });
    if (dupe) throw new ConflictException(`${email} already has access or a pending invite.`);

    const orgId = await this.orgIdFor(businessId);
    const clerkRole = CLERK_ROLE[input.role];
    const now = new Date();
    const row = this.teamRepo.create({
      business_id: businessId,
      email,
      role: input.role,
      invited_by_clerk_id: actorId,
      access_expires_at: expiresAt,
      invited_at: now,
    });

    const existingUserId = await this.clerk.findUserIdByEmail(email);
    if (existingUserId) {
      if (existingUserId === actorId) throw new BadRequestException('You already own this business.');
      if (await this.clerk.isMember(orgId, existingUserId)) {
        throw new ConflictException(`${email} is already a member of this business.`);
      }
      await this.clerk.addMember(orgId, existingUserId, clerkRole);
      row.status = 'active';
      row.clerk_user_id = existingUserId;
      row.accepted_at = now;
    } else {
      row.status = 'pending';
      row.clerk_invitation_id = await this.clerk.invite(orgId, email, clerkRole, actorId, this.signUpUrl());
    }

    const saved = await this.teamRepo.save(row);
    await this.audit(businessId, actorId, row.status === 'active' ? 'team.add' : 'team.invite', saved, null, {
      email, role: input.role, status: saved.status, access_expires_at: expiresAt,
    });
    return this.view(saved);
  }

  async resend(businessId: string, actorId: string, id: string): Promise<TeamMemberView> {
    await this.assertOwner(businessId, actorId);
    return this.reissue(businessId, id, actorId, actorId, { email: '' });
  }

  /**
   * Phase 40.7 — resend from the admin console. The Clerk invite still comes
   * from the owner who sent the first one; the business audit log records
   * that a platform admin asked for it.
   */
  async adminResend(businessId: string, id: string, adminUserId: string): Promise<TeamMemberView> {
    const row = await this.find(businessId, id);
    return this.reissue(businessId, id, row.invited_by_clerk_id, adminUserId, { email: '', by: 'platform_admin' });
  }

  private async reissue(businessId: string, id: string, inviterId: string, auditActorId: string, extra: Record<string, any>): Promise<TeamMemberView> {
    const row = await this.find(businessId, id);
    if (row.status !== 'pending') throw new BadRequestException('Only pending invites can be resent.');
    const orgId = await this.orgIdFor(businessId);
    if (row.clerk_invitation_id) await this.clerk.revokeInvite(orgId, row.clerk_invitation_id, inviterId);
    row.clerk_invitation_id = await this.clerk.invite(orgId, row.email, CLERK_ROLE[row.role], inviterId, this.signUpUrl());
    row.invited_at = new Date();
    const saved = await this.teamRepo.save(row);
    await this.audit(businessId, auditActorId, 'team.resend', saved, null, { ...extra, email: row.email });
    return this.view(saved);
  }

  async revoke(businessId: string, actorId: string, id: string): Promise<TeamMemberView> {
    await this.assertOwner(businessId, actorId);
    const row = await this.find(businessId, id);
    if (row.status !== 'pending') throw new BadRequestException('Only pending invites can be revoked. Use remove for people who already have access.');
    const orgId = await this.orgIdFor(businessId);
    if (row.clerk_invitation_id) await this.clerk.revokeInvite(orgId, row.clerk_invitation_id, actorId);
    return this.end(row, 'revoked', actorId, 'team.revoke');
  }

  async remove(businessId: string, actorId: string, id: string): Promise<TeamMemberView> {
    await this.assertOwner(businessId, actorId);
    const row = await this.find(businessId, id);
    if (row.status === 'pending') return this.revoke(businessId, actorId, id);
    if (row.status !== 'active') throw new BadRequestException('This person no longer has access.');
    const orgId = await this.orgIdFor(businessId);
    if (row.clerk_user_id) await this.clerk.removeMember(orgId, row.clerk_user_id);
    return this.end(row, 'removed', actorId, 'team.remove');
  }

  async setExpiry(businessId: string, actorId: string, id: string, value: string | null): Promise<TeamMemberView> {
    await this.assertOwner(businessId, actorId);
    const row = await this.find(businessId, id);
    if (!SEAT_STATUSES.includes(row.status)) throw new BadRequestException('This person no longer has access.');
    const old = row.access_expires_at;
    row.access_expires_at = this.parseExpiry(value);
    const saved = await this.teamRepo.save(row);
    await this.audit(businessId, actorId, 'team.expiry', saved, { access_expires_at: old }, { access_expires_at: saved.access_expires_at });
    return this.view(saved);
  }

  // ── Jobs ────────────────────────────────────────────────────────────────

  /** Daily: end access whose end date has passed. */
  async expireDue(now: Date = new Date()): Promise<number> {
    const due = await this.teamRepo.find({
      where: { status: In(SEAT_STATUSES), access_expires_at: LessThan(now) },
    });
    for (const row of due) {
      try {
        const orgId = await this.orgIdFor(row.business_id);
        if (row.status === 'pending' && row.clerk_invitation_id) await this.clerk.revokeInvite(orgId, row.clerk_invitation_id);
        if (row.status === 'active' && row.clerk_user_id) await this.clerk.removeMember(orgId, row.clerk_user_id);
        await this.end(row, 'expired', 'system', 'team.expire');
      } catch (err: any) {
        this.logger.error(`Could not expire team member ${row.id}: ${err?.message}`);
      }
    }
    return due.length;
  }

  /** Move pending invites that were accepted in Clerk to active. */
  async syncPending(businessId?: string): Promise<void> {
    const pending = await this.teamRepo.find({
      where: { status: 'pending', clerk_invitation_id: Not(IsNull()), ...(businessId ? { business_id: businessId } : {}) },
    });
    for (const row of pending) {
      try {
        const orgId = await this.orgIdFor(row.business_id);
        const status = await this.clerk.inviteStatus(orgId, row.clerk_invitation_id!);
        if (status === 'accepted') {
          row.status = 'active';
          row.accepted_at = new Date();
          row.clerk_user_id = await this.clerk.findUserIdByEmail(row.email);
          await this.teamRepo.save(row);
          await this.audit(row.business_id, row.clerk_user_id ?? 'system', 'team.accept', row, null, { email: row.email });
        } else if (status === 'revoked' || status === 'expired') {
          await this.end(row, status === 'revoked' ? 'revoked' : 'expired', 'system', `team.${status}`);
        }
      } catch (err: any) {
        this.logger.warn(`Could not sync invite ${row.id}: ${err?.message}`);
      }
    }
  }

  /**
   * True when this Clerk user is an invited accountant/viewer rather than
   * the owner. Invited people cannot manage the team.
   */
  async isInvitedMember(businessId: string, clerkUserId: string): Promise<boolean> {
    const n = await this.teamRepo.count({
      where: { business_id: businessId, clerk_user_id: clerkUserId, status: 'active' },
    });
    return n > 0;
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private async assertOwner(businessId: string, actorId: string): Promise<void> {
    if (await this.isInvitedMember(businessId, actorId)) {
      throw new ForbiddenException('Only the business owner can manage who has access.');
    }
  }

  private async find(businessId: string, id: string): Promise<TeamMember> {
    const row = await this.teamRepo.findOne({ where: { id, business_id: businessId } });
    if (!row) throw new NotFoundException('Team member not found.');
    return row;
  }

  private async end(row: TeamMember, status: 'revoked' | 'removed' | 'expired', actorId: string, action: string): Promise<TeamMemberView> {
    const old = row.status;
    row.status = status;
    row.ended_at = new Date();
    const saved = await this.teamRepo.save(row);
    await this.audit(row.business_id, actorId, action, saved, { status: old }, { status, email: row.email });
    return this.view(saved);
  }

  private async planFor(businessId: string): Promise<Plan | null> {
    const sub = await this.subscriptionRepo.findOne({ where: { business_id: businessId } });
    if (!sub || sub.status === 'incomplete') return null;
    return sub.plan;
  }

  private async orgIdFor(businessId: string): Promise<string> {
    const business = await this.businessRepo.findOne({ where: { id: businessId } });
    if (!business?.clerk_org_id) throw new BadRequestException('This business is not linked to an organization yet.');
    return business.clerk_org_id;
  }

  private parseExpiry(value: string | null | undefined): Date | null {
    if (!value) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) throw new BadRequestException('Access end date is not a valid date.');
    if (d.getTime() <= Date.now()) throw new BadRequestException('Access end date must be in the future.');
    return d;
  }

  private signUpUrl(): string {
    const base = process.env.FRONTEND_URL?.split(',')[0]?.trim() || 'https://gettempo.ca';
    return `${base}/sign-up`;
  }

  private async audit(
    businessId: string,
    userId: string,
    action: string,
    row: TeamMember,
    oldValues: Record<string, any> | null,
    newValues: Record<string, any> | null,
  ): Promise<void> {
    try {
      await this.auditRepo.save(this.auditRepo.create({
        business_id: businessId,
        user_id: userId,
        action,
        entity_type: 'team_member',
        entity_id: row.id,
        old_values: oldValues,
        new_values: newValues,
      }));
    } catch (err: any) {
      this.logger.error(`Audit log failed for ${action}: ${err?.message}`);
    }
  }

  private view(r: TeamMember): TeamMemberView {
    return {
      id: r.id,
      email: r.email,
      role: r.role,
      status: r.status,
      access_expires_at: r.access_expires_at,
      invited_at: r.invited_at,
      accepted_at: r.accepted_at,
    };
  }
}
