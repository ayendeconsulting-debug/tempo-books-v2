'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Users } from 'lucide-react';
import { useApi, withQuery } from '@/lib/api';
import { ago, date } from '@/lib/format';
import type { AdminUser, Paged } from '@/lib/types';
import {
  type Column, Avatar, DataTable, Empty, NameCell, Page, PageTitle, Pagination, Panel, Pill, RefreshButton, SearchInput, useDebounced,
} from '@/components/kit';

/** Phase 40.7 — every person with a Tempo sign-in (from Clerk). */
export function UsersClient() {
  const router = useRouter();
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(1);
  const dq = useDebounced(q);
  React.useEffect(() => { setPage(1); }, [dq]);
  const list = useApi<Paged<AdminUser> & { available?: boolean }>(withQuery('admin/console/users', { q: dq, page, pageSize: 25 }));

  const columns: Column<AdminUser>[] = [
    {
      key: 'name', header: 'Person',
      cell: (u) => (
        <NameCell leading={<Avatar name={u.name || u.email || '?'} src={u.image_url} />}
          title={<span className="flex items-center gap-2">{u.name || 'No name'}{u.platform_role === 'admin' ? <Pill tone="info">Admin</Pill> : null}{u.banned ? <Pill tone="bad">Banned</Pill> : null}</span>}
          sub={u.email ?? undefined} />
      ),
    },
    {
      key: '2fa', header: 'Two-step', hideBelow: 'md',
      cell: (u) => u.two_factor_enabled
        ? <span className="inline-flex items-center gap-1.5 text-[13px] text-success"><ShieldCheck className="h-3.5 w-3.5" />On</span>
        : <span className="text-[13px] text-muted-foreground">Off</span>,
    },
    { key: 'active', header: 'Last active', hideBelow: 'sm', cell: (u) => <span className="text-muted-foreground">{ago(u.last_active_at ?? u.last_sign_in_at)}</span> },
    { key: 'created', header: 'Joined', hideBelow: 'lg', cell: (u) => <span className="text-muted-foreground">{date(u.created_at)}</span> },
  ];

  return (
    <Page>
      <PageTitle eyebrow="Customers" title="Users"
        description="Everyone who can sign in to Tempo. Search by name or email, then open a person to see their businesses."
        actions={<RefreshButton onClick={list.reload} loading={list.loading} />} />
      <Panel flush>
        <div className="flex justify-end border-b border-border px-5 py-4">
          <SearchInput value={q} onChange={setQ} placeholder="Search name or email" />
        </div>
        {list.data && list.data.available === false ? (
          <p className="px-5 py-10 text-center text-[13px] text-muted-foreground">The API has no Clerk secret key, so users cannot be listed here.</p>
        ) : (
          <DataTable columns={columns} rows={list.data?.rows} rowKey={(u) => u.id} loading={list.loading} error={list.error} onRetry={list.reload}
            onRowClick={(u) => router.push(`/customers/users/${u.id}`)}
            empty={<Empty icon={<Users />} title="No people match" description="Try another name or email." />} />
        )}
        {list.data && list.data.total > list.data.pageSize ? (
          <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />
        ) : null}
      </Panel>
    </Page>
  );
}
