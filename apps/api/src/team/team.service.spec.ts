import { ConflictException, ForbiddenException } from '@nestjs/common';
import { TeamService } from './team.service';
import { checkSeat } from './team-rules';
import { ClerkTeamApi } from './clerk-team.gateway';
import { FakeRepo } from '../test-utils/fake-repo';

function fakeClerk(existing: Record<string, string> = {}): ClerkTeamApi & { calls: string[] } {
  const calls: string[] = [];
  let n = 0;
  return {
    calls,
    findUserIdByEmail: jest.fn(async (email: string) => existing[email] ?? null),
    isMember: jest.fn(async () => false),
    addMember: jest.fn(async (_o, u, r) => { calls.push(`add:${u}:${r}`); }),
    removeMember: jest.fn(async (_o, u) => { calls.push(`remove:${u}`); }),
    invite: jest.fn(async (_o, e, r) => { calls.push(`invite:${e}:${r}`); return `inv_${++n}`; }),
    revokeInvite: jest.fn(async (_o, id) => { calls.push(`revoke:${id}`); }),
    inviteStatus: jest.fn(async () => 'pending'),
  };
}

describe('team seat rules', () => {
  it('Basic has no seats and points to an upgrade', () => {
    const r = checkSeat('basic', 'accountant', 0);
    expect(r).toMatchObject({ ok: false, reason: 'upgrade' });
  });
  it('Pro: 1 accountant, no viewers', () => {
    expect(checkSeat('pro', 'accountant', 0).ok).toBe(true);
    expect(checkSeat('pro', 'accountant', 1)).toMatchObject({ ok: false, reason: 'full', message: expect.stringContaining('Remove one to add another') });
    expect(checkSeat('pro', 'viewer', 0)).toMatchObject({ ok: false, reason: 'upgrade' });
  });
  it('Business: 1 accountant + 3 viewers', () => {
    expect(checkSeat('business', 'viewer', 2).ok).toBe(true);
    expect(checkSeat('business', 'viewer', 3)).toMatchObject({ ok: false, reason: 'full' });
  });
  it('no paid plan means no seats', () => {
    expect(checkSeat(null, 'viewer', 0).ok).toBe(false);
  });
});

describe('TeamService', () => {
  let team: FakeRepo<any>;
  let subs: FakeRepo<any>;
  let audit: FakeRepo<any>;
  let clerk: ReturnType<typeof fakeClerk>;
  let service: TeamService;

  function build(plan: string, existing: Record<string, string> = {}) {
    team = new FakeRepo<any>();
    subs = new FakeRepo<any>([{ business_id: 'b1', plan, status: 'active' }]);
    audit = new FakeRepo<any>();
    const businesses = new FakeRepo<any>([{ id: 'b1', clerk_org_id: 'org_1' }]);
    clerk = fakeClerk(existing);
    service = new TeamService(team as any, businesses as any, subs as any, audit as any, clerk);
  }

  it('invites a new person through Clerk and logs it', async () => {
    build('pro');
    const m = await service.invite('b1', 'owner', { email: ' CPA@Example.com ', role: 'accountant' });
    expect(m).toMatchObject({ email: 'cpa@example.com', role: 'accountant', status: 'pending' });
    expect(clerk.calls).toEqual(['invite:cpa@example.com:org:admin']);
    expect(audit.rows[0]).toMatchObject({ action: 'team.invite', entity_type: 'team_member', user_id: 'owner' });
  });

  it('gives an existing Clerk user access straight away', async () => {
    build('business', { 'view@example.com': 'user_v' });
    const m = await service.invite('b1', 'owner', { email: 'view@example.com', role: 'viewer' });
    expect(m.status).toBe('active');
    expect(clerk.calls).toEqual(['add:user_v:org:member']);
  });

  it('enforces the cap with "Remove one to add another"', async () => {
    build('pro');
    await service.invite('b1', 'owner', { email: 'a@x.co', role: 'accountant' });
    await expect(service.invite('b1', 'owner', { email: 'b@x.co', role: 'accountant' })).rejects.toThrow(ConflictException);
  });

  it('Basic gets an upgrade prompt', async () => {
    build('basic');
    await expect(service.invite('b1', 'owner', { email: 'a@x.co', role: 'accountant' })).rejects.toThrow(ForbiddenException);
  });

  it('revoke frees the seat; resend replaces the Clerk invite', async () => {
    build('pro');
    const m = await service.invite('b1', 'owner', { email: 'a@x.co', role: 'accountant' });
    await service.resend('b1', 'owner', m.id);
    expect(clerk.calls).toEqual(['invite:a@x.co:org:admin', 'revoke:inv_1', 'invite:a@x.co:org:admin']);
    await service.revoke('b1', 'owner', m.id);
    expect(team.rows[0].status).toBe('revoked');
    await expect(service.invite('b1', 'owner', { email: 'b@x.co', role: 'accountant' })).resolves.toMatchObject({ status: 'pending' });
  });

  it('remove takes away Clerk membership', async () => {
    build('business', { 'v@x.co': 'user_v' });
    const m = await service.invite('b1', 'owner', { email: 'v@x.co', role: 'viewer' });
    await service.remove('b1', 'owner', m.id);
    expect(clerk.calls).toContain('remove:user_v');
    expect(team.rows[0].status).toBe('removed');
  });

  it('invited people cannot manage the team', async () => {
    build('business', { 'cpa@x.co': 'user_cpa' });
    await service.invite('b1', 'owner', { email: 'cpa@x.co', role: 'accountant' });
    await expect(service.invite('b1', 'user_cpa', { email: 'v@x.co', role: 'viewer' })).rejects.toThrow('Only the business owner');
  });

  it('expires access past its end date', async () => {
    build('business', { 'v@x.co': 'user_v' });
    const m = await service.invite('b1', 'owner', { email: 'v@x.co', role: 'viewer', access_expires_at: new Date(Date.now() + 86_400_000).toISOString() });
    const n = await service.expireDue(new Date(Date.now() + 2 * 86_400_000));
    expect(n).toBe(1);
    expect(team.rows.find((r) => r.id === m.id).status).toBe('expired');
    expect(clerk.calls).toContain('remove:user_v');
  });

  it('marks accepted invites active', async () => {
    build('pro', {});
    await service.invite('b1', 'owner', { email: 'a@x.co', role: 'accountant' });
    (clerk.inviteStatus as jest.Mock).mockResolvedValue('accepted');
    (clerk.findUserIdByEmail as jest.Mock).mockResolvedValue('user_a');
    const view = await service.list('b1');
    expect(view.members[0]).toMatchObject({ status: 'active' });
    expect(view.seats.accountant).toEqual({ used: 1, cap: 1 });
  });
});
