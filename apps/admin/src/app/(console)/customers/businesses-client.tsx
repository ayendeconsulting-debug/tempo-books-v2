'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Building2 } from 'lucide-react';
import { useApi, withQuery } from '@/lib/api';
import { ago, date, money, titleCase } from '@/lib/format';
import type { BusinessRow, Paged } from '@/lib/types';
import {
  type Column, DataTable, Empty, NameCell, Avatar, Page, PageTitle, Pagination, Panel, PlanPill, RefreshButton,
  SearchInput, Segmented, SelectField, StatusPill, useDebounced,
} from '@/components/kit';

const STATUS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'past_due', label: 'Past due' },
  { value: 'read_only', label: 'Read only' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'comp', label: 'Comp' },
  { value: 'incomplete', label: 'Not paid' },
];

/** Phase 40.7 — every business, with search, plan, status and last activity. */
export function BusinessesClient() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = React.useState(params.get('q') ?? '');
  const [plan, setPlan] = React.useState('');
  const [status, setStatus] = React.useState(params.get('status') ?? '');
  const [page, setPage] = React.useState(1);
  const dq = useDebounced(q);

  React.useEffect(() => { setPage(1); }, [dq, plan, status]);
  React.useEffect(() => { setQ(params.get('q') ?? ''); }, [params]);

  const list = useApi<Paged<BusinessRow>>(withQuery('admin/console/businesses', { q: dq, plan, status, page, pageSize: 25 }));

  const columns: Column<BusinessRow>[] = [
    {
      key: 'name', header: 'Business',
      cell: (b) => <NameCell leading={<Avatar name={b.name} />} title={b.name} sub={b.customer_email ?? titleCase(b.mode)} />,
    },
    { key: 'plan', header: 'Plan', cell: (b) => <PlanPill plan={b.plan} /> },
    { key: 'status', header: 'Status', cell: (b) => <StatusPill status={b.status} comp={!!b.is_comp} /> },
    {
      key: 'mrr', header: 'MRR', align: 'right', hideBelow: 'md',
      cell: (b) => b.is_comp ? <span className="text-muted-foreground">Comp</span> : money(b.monthly_amount_cents),
    },
    { key: 'team', header: 'Team', align: 'right', hideBelow: 'lg', cell: (b) => (b.team_count ? b.team_count : <span className="text-muted-foreground">—</span>) },
    { key: 'active', header: 'Last active', hideBelow: 'sm', cell: (b) => <span className="text-muted-foreground">{ago(b.last_active_at)}</span> },
    { key: 'created', header: 'Joined', hideBelow: 'xl', cell: (b) => <span className="text-muted-foreground">{date(b.created_at)}</span> },
  ];

  return (
    <Page>
      <PageTitle eyebrow="Customers" title="Businesses"
        description="Search by business name, billing email, business id or Clerk org id. Open a business for its read-only details."
        actions={<RefreshButton onClick={list.reload} loading={list.loading} />} />
      <Panel flush>
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <Segmented label="Status" value={status} onChange={setStatus} options={STATUS} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <SelectField label="Plan" value={plan} onChange={setPlan}
              options={[{ value: '', label: 'All plans' }, { value: 'basic', label: 'Basic' }, { value: 'pro', label: 'Pro' }, { value: 'business', label: 'Business' }]} />
            <SearchInput value={q} onChange={setQ} placeholder="Search businesses" />
          </div>
        </div>
        <DataTable
          columns={columns}
          rows={list.data?.rows}
          rowKey={(b) => b.id}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          onRowClick={(b) => router.push(`/customers/${b.id}`)}
          empty={<Empty icon={<Building2 />} title="No businesses match" description="Try a different search or filter." />}
        />
        {list.data && list.data.total > list.data.pageSize ? (
          <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />
        ) : null}
      </Panel>
    </Page>
  );
}
