'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowUpRight, Bot, Building2, CreditCard, TrendingDown, UserPlus, Wallet } from 'lucide-react';
import { useApi, withQuery } from '@/lib/api';
import { count, dollars, money, pct, ago } from '@/lib/format';
import type { Insights, Paged, SubscriptionRow } from '@/lib/types';
import { BarList, TrendChart } from '@/components/charts';
import { ActivationPanel } from './activation-panel';
import { ErrorState, Page, PageTitle, Panel, PlanPill, RefreshButton, Segmented, Stat, StatGrid, StatusPill } from '@/components/kit';

const RANGES = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: '12mo', label: '12 months' },
  { value: 'all', label: 'All time' },
] as const;
type Range = (typeof RANGES)[number]['value'];

/** Phase 40.7 — Overview: sign-ups, paying businesses by plan, MRR, churn, failed payments. */
export function OverviewClient() {
  const router = useRouter();
  const [range, setRange] = React.useState<Range>('30d');
  const insights = useApi<Insights>(withQuery('admin/insights', { range }));
  const attention = useApi<Paged<SubscriptionRow>>('admin/console/subscriptions?status=attention&pageSize=6');
  const d = insights.data;
  const loading = insights.loading && !d;

  const signups = d?.users.signupsOverTime.reduce((a, r) => a + r.count, 0) ?? 0;
  const paying = d ? d.users.active + d.users.past_due : 0;
  const rangeLabel = RANGES.find((r) => r.value === range)?.label.toLowerCase();
  const aiShare = d && d.engagement.aiGlobalCap ? Math.round((d.engagement.aiCallsThisMonth / d.engagement.aiGlobalCap) * 100) : 0;

  return (
    <Page>
      <PageTitle
        eyebrow="Tempo Books"
        title="Overview"
        description="Revenue, growth and account health across every business."
        actions={
          <>
            <Segmented label="Date range" value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r.value, label: r.label }))} />
            <RefreshButton onClick={() => { void insights.reload(); void attention.reload(); }} loading={insights.loading} />
          </>
        }
      />

      {insights.error ? (
        <Panel><ErrorState message={insights.error} onRetry={insights.reload} /></Panel>
      ) : (
        <div className="flex flex-col gap-6">
          <StatGrid>
            <Stat label="Monthly recurring revenue" icon={<Wallet />} loading={loading}
              value={money(d?.revenue.mrrCents)} note={d ? `${money(d.revenue.arrCents)} a year · ${money(d.revenue.arpu)} per business` : undefined} />
            <Stat label="Paying businesses" icon={<Building2 />} loading={loading} href="/billing"
              value={count(paying)} note={d ? `${count(d.users.total)} businesses with a plan record` : undefined} />
            <Stat label={`Sign-ups, ${rangeLabel}`} icon={<UserPlus />} loading={loading}
              value={count(signups)} note={d ? `${pct(d.users.trialToPaidRate)} of finished sign-ups pay` : undefined} tone="neutral" />
            <Stat label="Churn, last 30 days" icon={<TrendingDown />} loading={loading}
              value={pct(d?.users.churnRate)} tone={d && d.users.churnRate > 5 ? 'bad' : 'good'}
              note={d ? `${count(d.users.cancelled)} cancelled in total` : undefined} />
          </StatGrid>

          <div className="grid gap-6 xl:grid-cols-3">
            <Panel className="xl:col-span-2" title="Sign-ups" description={`New businesses, ${rangeLabel}`}>
              {loading ? <div className="skeleton h-[240px] w-full" /> : <TrendChart data={d?.users.signupsOverTime ?? []} label="Sign-ups" />}
            </Panel>
            <Panel title="Paying businesses by plan" description="Active and past due, comp accounts left out">
              {loading ? (
                <div className="flex flex-col gap-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-8" />)}</div>
              ) : (
                <BarList
                  items={['basic', 'pro', 'business'].map((p) => {
                    const row = d?.revenue.planBreakdown.find((x) => x.plan === p);
                    return { label: p, value: row?.count ?? 0, sub: `${money(row?.mrr ?? 0)}/mo`, tone: p === 'business' ? 'primary' : p === 'pro' ? 'info' : 'muted' } as const;
                  })}
                  format={(v) => count(v)}
                />
              )}
            </Panel>
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Panel title="Payments" description="Accounts that need a nudge" className="xl:col-span-2" flush
              actions={<Link href="/billing?status=attention" className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline">Open billing<ArrowUpRight className="h-3.5 w-3.5" /></Link>}>
              <div className="grid grid-cols-3 divide-x divide-border border-b border-border">
                <MiniStat label="Failed payments" value={count(d?.users.past_due)} tone={d && d.users.past_due ? 'warn' : undefined} />
                <MiniStat label="Read only" value={count(d?.users.read_only)} tone={d && d.users.read_only ? 'bad' : undefined} />
                <MiniStat label="Failure rate" value={pct(d?.revenue.paymentFailureRate)} />
              </div>
              {attention.data?.rows.length ? (
                <ul className="divide-y divide-border">
                  {attention.data.rows.map((s) => (
                    <li key={s.business_id}>
                      <button type="button" onClick={() => router.push(`/customers/${s.business_id}`)}
                        className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-accent/60">
                        <AlertTriangle className={s.status === 'read_only' ? 'h-4 w-4 text-danger' : 'h-4 w-4 text-warning'} aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">{s.name}</p>
                          <p className="truncate text-[12px] text-muted-foreground">{s.customer_email ?? 'No billing email'}{s.read_only_since ?? s.past_due_since ? ` · since ${ago(s.read_only_since ?? s.past_due_since)}` : ''}</p>
                        </div>
                        <PlanPill plan={s.plan} />
                        <StatusPill status={s.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">{attention.loading ? 'Loading…' : 'No failed payments. Everyone is paid up.'}</p>
              )}
            </Panel>

            <div className="flex flex-col gap-6">
              <Panel title="Usage this month">
                <ul className="flex flex-col gap-4 text-sm">
                  <Row label="Transactions sorted" value={count(d?.engagement.classifiedThisMonth)} />
                  <Row label="Bank connections" value={count(d?.engagement.plaidConnections)} />
                  <Row label="Businesses" value={count(d?.engagement.activeBizCount)} />
                  <li>
                    <div className="flex items-baseline justify-between"><span className="text-muted-foreground">AI calls</span>
                      <span className="tabular-nums font-medium text-foreground">{count(d?.engagement.aiCallsThisMonth)} <span className="text-muted-foreground">/ {count(d?.engagement.aiGlobalCap)}</span></span></div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className={aiShare >= 90 ? 'h-full bg-danger' : aiShare >= 70 ? 'h-full bg-warning' : 'h-full bg-primary'} style={{ width: `${Math.min(100, aiShare)}%` }} />
                    </div>
                  </li>
                </ul>
              </Panel>
              <Panel title="Growth" actions={<Link href="/growth/leads" className="text-[13px] font-medium text-primary hover:underline">Leads</Link>}>
                <ul className="flex flex-col gap-4 text-sm">
                  <Row label="Leads" value={count(d?.funnel.totalLeads)} />
                  <Row label="Lead to sign-up" value={pct(d?.funnel.leadToSignupRate)} />
                  <Row label="Campaign emails sent" value={count(d?.funnel.emailsSent)} />
                  <Row label="Referral sign-ups" value={count(d?.funnel.referralSummary.totalSignups)} />
                  <Row label="Commission owed" value={dollars(d?.funnel.referralSummary.totalCommissionAccrued)} />
                </ul>
              </Panel>
            </div>
          </div>

          <ActivationPanel range={range} rangeLabel={rangeLabel} />

          <p className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />Revenue comes from Stripe webhooks; comp and demo accounts are not counted.
            <span className="mx-1">·</span><Bot className="h-3.5 w-3.5" aria-hidden="true" /><Link href="/autopilot" className="hover:text-foreground hover:underline">Autopilot health</Link>
          </p>
        </div>
      )}
    </Page>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'bad' }) {
  return (
    <div className="px-5 py-4">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className={tone === 'bad' ? 'mt-1 text-xl font-semibold tabular-nums text-danger' : tone === 'warn' ? 'mt-1 text-xl font-semibold tabular-nums text-warning' : 'mt-1 text-xl font-semibold tabular-nums text-foreground'}>{value}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <li className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums font-medium text-foreground">{value}</span>
    </li>
  );
}
