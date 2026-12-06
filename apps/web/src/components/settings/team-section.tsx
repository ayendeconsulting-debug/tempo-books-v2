'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { Loader2, Mail, UserPlus, Users } from 'lucide-react';
import type { Plan } from '@tempo/core';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toastError, toastSuccess } from '@/lib/toast';
import { cn } from '@/lib/utils';
import {
  inviteTeamMember, removeTeamMember, resendTeamInvite, revokeTeamInvite, setTeamExpiry,
} from '@/app/(app)/settings/actions';

type Role = 'accountant' | 'viewer';

export interface TeamMember {
  id: string;
  email: string;
  role: Role;
  status: 'pending' | 'active' | string;
  access_expires_at: string | null;
  invited_at: string | null;
  accepted_at: string | null;
}

export interface TeamView {
  plan: Plan | null;
  can_manage: boolean;
  seats: Record<Role, { used: number; cap: number }>;
  members: TeamMember[];
}

const ROLE_LABEL: Record<Role, string> = { accountant: 'Accountant', viewer: 'Viewer' };
const ROLE_HINT: Record<Role, string> = {
  accountant: 'Can view and change your books.',
  viewer: 'Can view your books and reports, but not change them.',
};

function fmt(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
}

export function TeamSection({ team }: { team: TeamView | null }) {
  const [pending, start] = useTransition();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('accountant');
  const [expires, setExpires] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!team) return null;
  const { seats, members, can_manage } = team;
  const totalCap = seats.accountant.cap + seats.viewer.cap;
  const roles = (['accountant', 'viewer'] as Role[]).filter((r) => seats[r].cap > 0);
  const roleFull = seats[role].cap > 0 && seats[role].used >= seats[role].cap;

  function act(fn: () => Promise<{ success: boolean; error?: string }>, done: string, after?: () => void) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.success) {
        setError(r.error ?? 'Something went wrong.');
        toastError('Team', r.error ?? 'Something went wrong.');
        return;
      }
      toastSuccess('Team', done);
      after?.();
    });
  }

  function invite(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return setError('Enter an email address.');
    const exp = expires ? new Date(`${expires}T23:59:59`).toISOString() : null;
    act(() => inviteTeamMember(email.trim(), role, exp), `Invite sent to ${email.trim()}.`, () => { setEmail(''); setExpires(''); });
  }

  return (
    <Card id="team">
      <CardHeader className="flex-row items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <CardTitle>Team</CardTitle>
        </div>
        {totalCap > 0 && (
          <span className="text-xs text-muted-foreground">
            {roles.map((r) => `${seats[r].used} of ${seats[r].cap} ${r === 'accountant' ? 'accountant' : 'viewer'}${seats[r].cap === 1 ? '' : 's'}`).join(' · ')}
          </span>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {totalCap === 0 ? (
          <div className="flex flex-col gap-3 rounded-lg bg-primary-light px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-foreground">Invite your accountant to work in your books. Included on Pro (1 accountant) and Business (1 accountant and 3 viewers).</p>
            <Link href="/settings#billing" className="inline-flex min-h-11 flex-none items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover">
              See plans
            </Link>
          </div>
        ) : (
          <>
            {members.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nobody else has access yet.</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {members.map((m) => (
                  <li key={m.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{m.email}</p>
                      <p className="text-xs text-muted-foreground">
                        {ROLE_LABEL[m.role]} ·{' '}
                        {m.status === 'pending' ? `Invited ${fmt(m.invited_at)}, waiting to accept` : `Joined ${fmt(m.accepted_at)}`}
                        {m.access_expires_at && ` · Access ends ${fmt(m.access_expires_at)}`}
                      </p>
                    </div>
                    {can_manage && (
                      <div className="flex flex-wrap gap-1.5">
                        {m.status === 'pending' && (
                          <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => resendTeamInvite(m.id), `Invite sent again to ${m.email}.`)}>
                            Resend
                          </Button>
                        )}
                        {m.access_expires_at && (
                          <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => setTeamExpiry(m.id, null), 'Access no longer ends.')}>
                            Remove end date
                          </Button>
                        )}
                        <Button size="sm" variant="outline" disabled={pending}
                          onClick={() => {
                            const verb = m.status === 'pending' ? 'Cancel the invite for' : 'Remove access for';
                            if (window.confirm(`${verb} ${m.email}?`)) {
                              act(() => (m.status === 'pending' ? revokeTeamInvite(m.id) : removeTeamMember(m.id)), m.status === 'pending' ? 'Invite cancelled.' : 'Access removed.');
                            }
                          }}>
                          {m.status === 'pending' ? 'Cancel invite' : 'Remove'}
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {can_manage && (
              <form onSubmit={invite} className="flex flex-col gap-3 rounded-lg border border-border p-4">
                <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <UserPlus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Invite someone
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="team-email">Email</Label>
                    <Input id="team-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="accountant@example.com" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="team-role">Role</Label>
                    <select id="team-role" value={role} onChange={(e) => setRole(e.target.value as Role)}
                      className="h-11 rounded-md border border-input bg-card px-3 text-sm text-foreground sm:h-10">
                      {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">{ROLE_HINT[role]}</p>
                <div className="flex flex-col gap-1.5 sm:max-w-xs">
                  <Label htmlFor="team-expires">Access ends (optional)</Label>
                  <Input id="team-expires" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
                </div>
                {roleFull && (
                  <p className="text-sm text-warning">
                    You&apos;re using {seats[role].cap === 1 ? `your 1 ${role} seat` : `all ${seats[role].cap} ${role} seats`}. Remove one to add another.
                  </p>
                )}
                {error && <p role="alert" className="text-sm text-danger">{error}</p>}
                <div className="flex justify-end">
                  <Button type="submit" disabled={pending || roleFull} className={cn('gap-2')}>
                    {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Mail className="h-4 w-4" aria-hidden="true" />}
                    Send invite
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">People who already use Tempo get access right away. Others get an email with a link to join.</p>
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
