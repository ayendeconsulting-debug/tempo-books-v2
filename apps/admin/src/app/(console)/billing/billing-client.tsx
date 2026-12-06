'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, CreditCard, ExternalLink, Gift, Lock, Wallet } from 'lucide-react';
import { useApi, withQuery } from '@/lib/api';
import { ago, count, date, money } from '@/lib/format';
import { type Paged, type SubscriptionRow, stripeUrl } from '@/lib/types';
import {
  type Column, DataTable, Empty, NameCell, Avatar, Page, PageTitle, Pagination, Panel, PlanPill, RefreshButton,
  SearchInput, Segmented, SelectField, Stat, StatGrid, StatusPill, useDebounced,
} from '@/components/kit';

type BillingList = Paged<SubscriptionRow> & {
  summary: { status: string; is_comp: boolean; count: number; mrr_cents: number }[];
  stripe_mode: 'test' | 'live';
};

const STATUS = [
  { value: '', label: 'All' },
  { value: 'attention', label: 'Needs attention' },
  { value: 'active', label: 'Active' },
  { value: 'past_due', label: 'Past due' },
  { value: 'read_only', label: 'Read only' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'comp', label: 'Comp' },
];

/** Phase 40.7 — subscriptions, past-due and read-only accounts, with Stripe links. */
export function BillingClient() {
  const router = useRouter();
  const params = useSearchParams();
  const [status, setStatus] = React.useState(params.get('status') ?? '');
  const [plan, setPlan] = React.useState('');
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(1);
  const dq = useDebounced(q);
  React.useEffect(() => { setPage(1); }, [dq, plan, status]);

  const list = useApi<BillingList>(withQuery('admin/console/subscriptions', { status, plan, q: dq, page, pageSize: 25 }));
  const sum = list.data?.summary ?? [];
  const paid = sum.filter((s) => !s.is_comp);
  const of = (st: string) => paid.filter((s) => s.status === st).reduce((a, s) => a + s.count, 0);
  const mrr = paid.filter((s) => s.status === 'active' || s.status === 'past_due').reduce((a, s) => a + s.mrr_cents, 0);
  const comp = sum.filter((s) => s.is_comp).reduce((a, s) => a + s.count, 0);
  const mode = list.data?.stripe_mode ?? 'test';
  const loading = list.loading && !list.data;

  const columns: Column<SubscriptionRow>[] = [
    { key: 'name', header: 'Business', cell: (s) => <NameCell leading={<Avatar name={s.name} />} title={s.name} sub={s.customer_email ?? 'No billing email'} /> },
    { key: 'plan', header: 'Plan', cell: (s) => <span className="flex items-center gap-2"><PlanPill plan={s.plan} /><span className="hidden text-[12px] capitalize text-muted-foreground sm:inline">{s.billing_cycle}</span></span> },
    { key: 'status', header: 'Status', cell: (s) => <StatusPill status={s.status} comp={s.is_comp} /> },
    { key: 'mrr', header: 'MRR', align: 'right', hideBelow: 'md', cell: (s) => s.is_comp ? <span className="text-muted-foreground">Comp</span> : money(s.monthly_amount_cents) },
    {
      key: 'when', header: 'Next / since', hideBelow: 'lg',
      cell: (s) => s.read_only_since ? <span className="text-danger">Read only {ago(s.read_only_since)}</span>
        : s.past_due_since ? <span className="text-warning">Past due {ago(s.past_due_since)}</span>
        : s.cancel_at_period_end ? <span className="text-muted-foreground">Ends {date(s.current_period_end)}</span>
        : s.scheduled_plan ? <span className="text-muted-foreground"><span className="capitalize">{s.scheduled_plan}</span> from {date(s.scheduled_change_at)}</span>
        : <span className="text-muted-foreground">{s.current_period_end ? `Renews ${date(s.current_period_end)}` : '—'}</span>,
    },
    {
      key: 'stripe', header: <span className="sr-only">Stripe</span>, align: 'right',
      cell: (s) => s.stripe_customer_id ? (
        <a href={s.stripe_subscription_id ? stripeUrl(mode, 'subscriptions', s.stripe_subscription_id) : stripeUrl(mode, 'customers', s.stripe_customer_id)}
          target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[13px] font-medium text-primary hover:bg-primary-light">
          Stripe<ExternalLink className="h-3.5 w-3.5" />
        </a>
      ) : <span className="text-[12px] text-muted-foreground">No Stripe</span>,
    },
  ];

  return (
    <Page>
      <PageTitle eyebrow="Customers" title="Billing"
        description={`Subscriptions as Stripe last reported them. Stripe links open the ${mode} dashboard.`}
        actions={<RefreshButton onClick={list.reload} loading={list.loading} />} />
      <div className="flex flex-col gap-6">
        <StatGrid>
          <Stat label="Monthly recurring revenue" icon={<Wallet />} loading={loading} value={money(mrr)} note="Active and past due, comp left out" />
          <Stat label="Active" icon={<CreditCard />} loading={loading} value={count(of('active'))} tone="good" />
          <Stat label="Past due" icon={<AlertTriangle />} loading={loading} value={count(of('past_due'))} tone={of('past_due') ? 'warn' : 'neutral'} note="Payment failed, still working" />
          <Stat label="Read only" icon={<Lock />} loading={loading} value={count(of('read_only'))} tone={of('read_only') ? 'bad' : 'neutral'} note={`${count(comp)} comp accounts`} />
        </StatGrid>
        <Panel flush>
          <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <Segmented label="Status" value={status} onChange={setStatus} options={STATUS} />
            <div className="flex flex-col gap-2 sm:flex-row">
              <SelectField label="Plan" value={plan} onChange={setPlan}
                options={[{ value: '', label: 'All plans' }, { value: 'basic', label: 'Basic' }, { value: 'pro', label: 'Pro' }, { value: 'business', label: 'Business' }]} />
              <SearchInput value={q} onChange={setQ} placeholder="Business or billing email" />
            </div>
          </div>
          <DataTable columns={columns} rows={list.data?.rows} rowKey={(s) => s.business_id} loading={list.loading} error={list.error} onRetry={list.reload}
            onRowClick={(s) => router.push(`/customers/${s.business_id}`)}
            empty={<Empty icon={status === 'comp' ? <Gift /> : <CreditCard />} title={status === 'attention' ? 'Nobody needs attention' : 'No subscriptions match'}
              description={status === 'attention' ? 'Every paying business is up to date.' : 'Try a different filter.'} />} />
          {list.data && list.data.total > list.data.pageSize ? (
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />
          ) : null}
        </Panel>
      </div>
    </Page>
  );
}
