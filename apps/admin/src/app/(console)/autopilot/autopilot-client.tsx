'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Bot, CheckCheck, PauseCircle, Undo2, Zap } from 'lucide-react';
import { useApi } from '@/lib/api';
import { ago, count, titleCase } from '@/lib/format';
import {
  type Column, Avatar, DataTable, Empty, ErrorState, Meter, NameCell, Page, PageTitle, Panel, RefreshButton, SearchInput, Stat, StatGrid,
} from '@/components/kit';

interface BizRow { business_id: string; name: string; auto_posted: number; confirmed: number; corrected: number; automation_pct: number | null; correction_pct: number | null }
interface Metrics {
  targets: { automation_pct: number; correction_pct: number };
  automation_pct: number | null; correction_pct: number | null;
  totals: { auto: number; confirmed: number; corrected: number };
  businesses: BizRow[];
  dropped: { business_id: string; name: string; mode: string; paused_reason: string; paused_at: string | null }[];
}

/** Phase 40.7 — Autopilot health: automation and correction rates per business, last 30 days. */
export function AutopilotClient() {
  const router = useRouter();
  const m = useApi<Metrics>('admin/autopilot/metrics');
  const [q, setQ] = React.useState('');
  const [sort, setSort] = React.useState<'auto' | 'correction'>('auto');
  const d = m.data;
  const loading = m.loading && !d;

  const rows = React.useMemo(() => {
    const list = (d?.businesses ?? []).filter((b) => !q || b.name.toLowerCase().includes(q.toLowerCase()));
    return sort === 'correction' ? [...list].sort((a, b) => (b.correction_pct ?? -1) - (a.correction_pct ?? -1)) : list;
  }, [d, q, sort]);

  const columns: Column<BizRow>[] = [
    { key: 'name', header: 'Business', cell: (b) => <NameCell leading={<Avatar name={b.name} />} title={b.name} /> },
    { key: 'auto', header: 'Posted by Autopilot', align: 'right', hideBelow: 'md', cell: (b) => count(b.auto_posted) },
    { key: 'confirmed', header: 'Confirmed', align: 'right', hideBelow: 'lg', cell: (b) => count(b.confirmed) },
    { key: 'corrected', header: 'Corrected', align: 'right', hideBelow: 'lg', cell: (b) => count(b.corrected) },
    {
      key: 'ar', header: <button type="button" onClick={() => setSort('auto')} aria-pressed={sort === 'auto'} className={sort === 'auto' ? 'uppercase tracking-[inherit] text-foreground' : 'uppercase tracking-[inherit] hover:text-foreground'}>Automation{sort === 'auto' ? ' ↓' : ''}</button>,
      cell: (b) => <Meter value={b.automation_pct} target={d?.targets.automation_pct ?? 80} />,
    },
    {
      key: 'cr', header: <button type="button" onClick={() => setSort('correction')} aria-pressed={sort === 'correction'} className={sort === 'correction' ? 'uppercase tracking-[inherit] text-foreground' : 'uppercase tracking-[inherit] hover:text-foreground'}>Corrections{sort === 'correction' ? ' ↓' : ''}</button>,
      cell: (b) => <Meter value={b.correction_pct} target={d?.targets.correction_pct ?? 3} invert />,
    },
  ];

  return (
    <Page>
      <PageTitle eyebrow="Product" title="Autopilot"
        description={`How much bookkeeping Autopilot does on its own, and how often people undo it. Targets: ${d?.targets.automation_pct ?? 80}% automated, under ${d?.targets.correction_pct ?? 3}% corrected. Last 30 days.`}
        actions={<RefreshButton onClick={m.reload} loading={m.loading} />} />
      {m.error ? <Panel><ErrorState message={m.error} onRetry={m.reload} /></Panel> : (
        <div className="flex flex-col gap-6">
          <StatGrid>
            <Stat label="Automation rate" icon={<Zap />} loading={loading} value={d?.automation_pct == null ? '—' : `${d.automation_pct}%`}
              tone={d?.automation_pct == null ? 'neutral' : d.automation_pct >= d.targets.automation_pct ? 'good' : 'bad'} note={`Target ${d?.targets.automation_pct ?? 80}% or more`} />
            <Stat label="Correction rate" icon={<Undo2 />} loading={loading} value={d?.correction_pct == null ? '—' : `${d.correction_pct}%`}
              tone={d?.correction_pct == null ? 'neutral' : d.correction_pct < d.targets.correction_pct ? 'good' : 'bad'} note={`Target under ${d?.targets.correction_pct ?? 3}%`} />
            <Stat label="Posted by Autopilot" icon={<Bot />} loading={loading} value={count(d?.totals.auto)} note={`${count(d?.totals.confirmed)} confirmed by people`} />
            <Stat label="Dropped to Suggest" icon={<PauseCircle />} loading={loading} value={count(d?.dropped.length)}
              tone={d?.dropped.length ? 'warn' : 'neutral'} note="Paused by Autopilot itself" />
          </StatGrid>

          <Panel title="Businesses dropped to Suggest" description="Autopilot switched these to Suggest after too many corrections. The owner can turn it back on." flush>
            {d?.dropped.length ? (
              <ul className="divide-y divide-border">
                {d.dropped.map((x) => (
                  <li key={x.business_id}>
                    <button type="button" onClick={() => router.push(`/customers/${x.business_id}`)}
                      className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-accent/60">
                      <PauseCircle className="h-4 w-4 flex-shrink-0 text-warning" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{x.name}</p>
                        <p className="truncate text-[12px] text-muted-foreground">{x.paused_reason}</p>
                      </div>
                      <span className="hidden text-[12px] text-muted-foreground sm:inline">{titleCase(x.mode)} · {ago(x.paused_at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center justify-center gap-2 px-5 py-8 text-[13px] text-muted-foreground">
                <CheckCheck className="h-4 w-4 text-success" />{loading ? 'Loading…' : 'No business has been dropped to Suggest.'}
              </p>
            )}
          </Panel>

          <Panel title="By business" flush actions={<SearchInput value={q} onChange={setQ} placeholder="Find a business" />}>
            <DataTable columns={columns} rows={d ? rows : undefined} rowKey={(b) => b.business_id} loading={m.loading}
              onRowClick={(b) => router.push(`/customers/${b.business_id}`)} minWidth={560}
              empty={<Empty icon={<Bot />} title="No Autopilot activity" description="No business had Autopilot activity in the last 30 days." />} />
          </Panel>
        </div>
      )}
    </Page>
  );
}
