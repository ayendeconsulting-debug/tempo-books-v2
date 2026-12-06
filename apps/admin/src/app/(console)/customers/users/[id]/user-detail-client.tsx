'use client';

import Link from 'next/link';
import { ArrowLeft, Building2, Eye, ShieldCheck, ShieldOff } from 'lucide-react';
import { useApi } from '@/lib/api';
import { ago, dateTime } from '@/lib/format';
import type { AdminUser } from '@/lib/types';
import { Avatar, CopyText, Empty, ErrorState, KeyValues, NameCell, Page, Panel, Pill, PlanPill, StatusPill } from '@/components/kit';

interface UserDetail {
  user: AdminUser;
  memberships: {
    org_id: string; org_name: string; role: string;
    business: { id: string; name: string; plan: string | null; status: string | null; is_comp: boolean | null } | null;
  }[];
}

/** Phase 40.7 — read-only person view: sign-in facts and the businesses they belong to. */
export function UserDetailClient({ id }: { id: string }) {
  const q = useApi<UserDetail>(`admin/console/users/${id}`);
  const back = (
    <Link href="/customers/users" className="mb-6 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground">
      <ArrowLeft className="h-4 w-4" />Users
    </Link>
  );
  if (q.error) return <Page>{back}<Panel><ErrorState message={q.error} onRetry={q.reload} /></Panel></Page>;
  if (!q.data) return <Page>{back}<div className="skeleton mb-8 h-12 w-72" /><div className="skeleton h-48" /></Page>;
  const { user: u, memberships } = q.data;

  return (
    <Page>
      {back}
      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={u.name || u.email || '?'} src={u.image_url} size={48} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-[24px] font-semibold tracking-[-0.02em] text-foreground">{u.name || 'No name'}</h1>
              {u.platform_role === 'admin' ? <Pill tone="info">Platform admin</Pill> : null}
              {u.banned ? <Pill tone="bad">Banned</Pill> : null}
            </div>
            <p className="mt-1 truncate text-[13px] text-muted-foreground">{u.email ?? 'No email'}</p>
          </div>
        </div>
        <Pill tone="info"><Eye className="h-3 w-3" />Read-only view</Pill>
      </header>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Sign-in">
          <KeyValues columns={1} items={[
            { label: 'Two-step verification', value: u.two_factor_enabled
              ? <span className="inline-flex items-center gap-1.5 text-success"><ShieldCheck className="h-4 w-4" />On</span>
              : <span className="inline-flex items-center gap-1.5 text-muted-foreground"><ShieldOff className="h-4 w-4" />Off</span> },
            { label: 'Last active', value: ago(u.last_active_at) },
            { label: 'Last sign-in', value: dateTime(u.last_sign_in_at) },
            { label: 'Joined', value: dateTime(u.created_at) },
            { label: 'Clerk user id', value: <CopyText value={u.id} /> },
          ]} />
        </Panel>
        <Panel title="Businesses" description="Organisations this person belongs to" className="xl:col-span-2" flush>
          {memberships.length === 0 ? (
            <div className="px-5 py-12"><Empty icon={<Building2 />} title="No businesses" description="This person has not created or joined a business." /></div>
          ) : (
            <ul className="divide-y divide-border">
              {memberships.map((m) => {
                const inner = (
                  <>
                    <NameCell leading={<Avatar name={m.business?.name ?? m.org_name ?? '?'} />} title={m.business?.name ?? m.org_name}
                      sub={m.business ? undefined : 'No matching business record'} />
                    <div className="ml-auto flex items-center gap-2">
                      <Pill>{m.role.replace('org:', '')}</Pill>
                      {m.business ? <><PlanPill plan={m.business.plan} /><StatusPill status={m.business.status} comp={!!m.business.is_comp} /></> : null}
                    </div>
                  </>
                );
                return (
                  <li key={m.org_id}>
                    {m.business ? (
                      <Link href={`/customers/${m.business.id}`} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-accent/60">{inner}</Link>
                    ) : <div className="flex items-center gap-4 px-5 py-3.5">{inner}</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </Page>
  );
}
