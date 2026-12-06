import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface AdminUserView {
  id: string;
  name: string;
  email: string | null;
  image_url: string | null;
  created_at: string | null;
  last_active_at: string | null;
  last_sign_in_at: string | null;
  two_factor_enabled: boolean;
  platform_role: string | null;
  banned: boolean;
}

/**
 * Phase 40.7 — read-only Clerk lookups for the admin console (users and
 * org memberships). Never signs in as, or acts for, a customer.
 */
@Injectable()
export class ClerkAdminLookup {
  private readonly logger = new Logger(ClerkAdminLookup.name);
  private client: any = null;

  constructor(private readonly config: ConfigService) {}

  get available(): boolean {
    return !!this.config.get<string>('CLERK_SECRET_KEY');
  }

  private async clerk(): Promise<any | null> {
    if (this.client) return this.client;
    const secretKey = this.config.get<string>('CLERK_SECRET_KEY');
    if (!secretKey) return null;
    const { createClerkClient } = await import('@clerk/backend');
    this.client = createClerkClient({ secretKey });
    return this.client;
  }

  async listUsers(q: string | undefined, limit: number, offset: number): Promise<{ users: AdminUserView[]; total: number }> {
    const clerk = await this.clerk();
    if (!clerk) return { users: [], total: 0 };
    const res = await clerk.users.getUserList({
      ...(q ? { query: q } : {}),
      limit,
      offset,
      orderBy: '-last_active_at',
    });
    const list = Array.isArray(res) ? res : res?.data ?? [];
    const total = Array.isArray(res) ? list.length : res?.totalCount ?? list.length;
    return { users: list.map(toView), total };
  }

  async getUser(userId: string): Promise<AdminUserView | null> {
    const clerk = await this.clerk();
    if (!clerk) return null;
    try {
      return toView(await clerk.users.getUser(userId));
    } catch {
      return null;
    }
  }

  /** Org ids (and roles) a user belongs to. */
  async userMemberships(userId: string): Promise<{ org_id: string; org_name: string; role: string }[]> {
    const clerk = await this.clerk();
    if (!clerk) return [];
    const res = await clerk.users.getOrganizationMembershipList({ userId, limit: 100 });
    const list = Array.isArray(res) ? res : res?.data ?? [];
    return list.map((m: any) => ({ org_id: m.organization?.id, org_name: m.organization?.name, role: m.role }));
  }

  /** People in a business's Clerk org. */
  async orgMembers(orgId: string): Promise<{ user_id: string; name: string; email: string | null; role: string; joined_at: string | null }[]> {
    const clerk = await this.clerk();
    if (!clerk) return [];
    try {
      const res = await clerk.organizations.getOrganizationMembershipList({ organizationId: orgId, limit: 100 });
      const list = Array.isArray(res) ? res : res?.data ?? [];
      return list.map((m: any) => {
        const u = m.publicUserData ?? {};
        return {
          user_id: u.userId,
          name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.identifier || 'Unknown',
          email: u.identifier ?? null,
          role: m.role,
          joined_at: m.createdAt ? new Date(m.createdAt).toISOString() : null,
        };
      });
    } catch (err) {
      this.logger.warn(`Org members lookup failed for ${orgId}: ${(err as Error).message}`);
      return [];
    }
  }

  /** Emails for a set of user ids (audit log display). */
  async emailsFor(userIds: string[]): Promise<Record<string, string>> {
    const clerk = await this.clerk();
    const ids = [...new Set(userIds.filter(Boolean))];
    if (!clerk || ids.length === 0) return {};
    try {
      const res = await clerk.users.getUserList({ userId: ids, limit: ids.length });
      const list = Array.isArray(res) ? res : res?.data ?? [];
      return Object.fromEntries(list.map((u: any) => [u.id, toView(u).email ?? u.id]));
    } catch {
      return {};
    }
  }
}

function toView(u: any): AdminUserView {
  const primary = (u.emailAddresses ?? []).find((e: any) => e.id === u.primaryEmailAddressId) ?? u.emailAddresses?.[0];
  const iso = (v: any) => (v ? new Date(v).toISOString() : null);
  return {
    id: u.id,
    name: [u.firstName, u.lastName].filter(Boolean).join(' ') || primary?.emailAddress || u.id,
    email: primary?.emailAddress ?? null,
    image_url: u.imageUrl ?? null,
    created_at: iso(u.createdAt),
    last_active_at: iso(u.lastActiveAt),
    last_sign_in_at: iso(u.lastSignInAt),
    two_factor_enabled: !!u.twoFactorEnabled,
    platform_role: (u.publicMetadata?.platform_role as string) ?? null,
    banned: !!u.banned,
  };
}
