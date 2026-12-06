import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Thin wrapper over the Clerk organization APIs the team feature needs.
 * Kept separate so TeamService can be unit tested with a fake.
 */
export interface ClerkTeamApi {
  findUserIdByEmail(email: string): Promise<string | null>;
  isMember(orgId: string, userId: string): Promise<boolean>;
  addMember(orgId: string, userId: string, role: string): Promise<void>;
  removeMember(orgId: string, userId: string): Promise<void>;
  invite(orgId: string, email: string, role: string, inviterUserId: string, redirectUrl: string): Promise<string>;
  revokeInvite(orgId: string, invitationId: string, requestingUserId?: string): Promise<void>;
  inviteStatus(orgId: string, invitationId: string): Promise<string | null>;
}

export const CLERK_TEAM_API = Symbol('CLERK_TEAM_API');

@Injectable()
export class ClerkTeamGateway implements ClerkTeamApi {
  private client: any = null;

  constructor(private readonly config: ConfigService) {}

  private async clerk(): Promise<any> {
    if (this.client) return this.client;
    const secretKey = this.config.get<string>('CLERK_SECRET_KEY');
    if (!secretKey) throw new ServiceUnavailableException('Team invites are not available right now.');
    const { createClerkClient } = await import('@clerk/backend');
    this.client = createClerkClient({ secretKey });
    return this.client;
  }

  async findUserIdByEmail(email: string): Promise<string | null> {
    const clerk = await this.clerk();
    const res = await clerk.users.getUserList({ emailAddress: [email], limit: 1 });
    const list = Array.isArray(res) ? res : res?.data ?? [];
    return list[0]?.id ?? null;
  }

  async isMember(orgId: string, userId: string): Promise<boolean> {
    const clerk = await this.clerk();
    const res = await clerk.organizations.getOrganizationMembershipList({ organizationId: orgId, userId: [userId], limit: 1 });
    const list = Array.isArray(res) ? res : res?.data ?? [];
    return list.length > 0;
  }

  async addMember(orgId: string, userId: string, role: string): Promise<void> {
    const clerk = await this.clerk();
    await clerk.organizations.createOrganizationMembership({ organizationId: orgId, userId, role });
  }

  async removeMember(orgId: string, userId: string): Promise<void> {
    const clerk = await this.clerk();
    try {
      await clerk.organizations.deleteOrganizationMembership({ organizationId: orgId, userId });
    } catch (err: any) {
      if (err?.status !== 404) throw err; // already gone
    }
  }

  async invite(orgId: string, email: string, role: string, inviterUserId: string, redirectUrl: string): Promise<string> {
    const clerk = await this.clerk();
    const inv = await clerk.organizations.createOrganizationInvitation({
      organizationId: orgId,
      emailAddress: email,
      role,
      inviterUserId,
      redirectUrl,
    });
    return inv.id;
  }

  async revokeInvite(orgId: string, invitationId: string, requestingUserId?: string): Promise<void> {
    const clerk = await this.clerk();
    try {
      await clerk.organizations.revokeOrganizationInvitation({ organizationId: orgId, invitationId, requestingUserId });
    } catch (err: any) {
      // Already accepted, revoked or expired on Clerk's side.
      if (![400, 404, 422].includes(err?.status)) throw err;
    }
  }

  async inviteStatus(orgId: string, invitationId: string): Promise<string | null> {
    const clerk = await this.clerk();
    try {
      const inv = await clerk.organizations.getOrganizationInvitation({ organizationId: orgId, invitationId });
      return inv?.status ?? null;
    } catch {
      return null;
    }
  }
}
