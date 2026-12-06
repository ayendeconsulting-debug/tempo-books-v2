import { PLAN_LABEL, PLAN_LIMITS, Plan } from '@tempo/core';
import type { TeamMemberStatus, TeamRole } from '../entities/team-member.entity';

/** Pure seat rules for "Invite your accountant" (Phase 40.3). */

export const SEAT_STATUSES: TeamMemberStatus[] = ['pending', 'active'];

/** Clerk organization role used for each Tempo team role. */
export const CLERK_ROLE: Record<TeamRole, string> = {
  accountant: 'org:admin',
  viewer: 'org:member',
};

export function seatCap(plan: Plan | null, role: TeamRole): number {
  if (!plan) return 0;
  return role === 'accountant' ? PLAN_LIMITS[plan].accountants : PLAN_LIMITS[plan].viewers;
}

export type SeatCheck =
  | { ok: true }
  | { ok: false; reason: 'upgrade' | 'full'; message: string };

/**
 * Can the owner add one more person with this role?
 * `used` counts pending and active people with that role.
 */
export function checkSeat(plan: Plan | null, role: TeamRole, used: number): SeatCheck {
  const cap = seatCap(plan, role);
  const noun = role === 'accountant' ? 'accountant' : 'viewer';
  if (cap === 0) {
    const where = role === 'accountant' ? 'Pro and Business plans' : 'the Business plan';
    const current = plan ? `Your ${PLAN_LABEL[plan]} plan` : 'Your account';
    return { ok: false, reason: 'upgrade', message: `${current} doesn't include ${noun} access. Upgrade to ${where} to invite one.` };
  }
  if (used >= cap) {
    const seats = cap === 1 ? `your 1 ${noun} seat` : `all ${cap} ${noun} seats`;
    return { ok: false, reason: 'full', message: `You're using ${seats}. Remove one to add another.` };
  }
  return { ok: true };
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}
