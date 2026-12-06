'use client';

import * as React from 'react';
import { CheckCircle2, Database, GitCommit, Layers, Server, XCircle } from 'lucide-react';
import { useApi } from '@/lib/api';
import { ago, count, dateTime, duration } from '@/lib/format';
import { cn } from '@tempo/ui/utils';
import { type Column, CopyText, DataTable, Empty, ErrorState, KeyValues, Page, PageTitle, Panel, Pill, RefreshButton } from '@/components/kit';

interface QueueRow { name: string; ok: boolean; paused?: boolean; waiting?: number; active?: number; delayed?: number; failed?: number; completed?: number; error?: string }
interface ErrRow { at: string; method: string; path: string; status: number; message: string; name: string }
interface SystemInfo {
  version: {
    commit: string | null; commit_message: string | null; branch: string | null; deployment_id: string | null;
    environment: string; started_at: string; uptime_s: number; node: string; latest_migration: string | null;
  };
  db: { ok: boolean; latency_ms: number | null; error?: string };
  redis: { ok: boolean };
  queues: QueueRow[];
  errors: ErrRow[];
}

/** Phase 40.7 — API health: database, Redis, job queues, recent server errors and the deployed version. */
export function SystemClient() {
  const s = useApi<SystemInfo>('admin/console/system');
  // Refresh every 30 seconds while the page is open.
  React.useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') void s.reload(); }, 30_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const d = s.data;

  const queueCols: Column<QueueRow>[] = [
    {
      key: 'name', header: 'Queue',
      cell: (q) => (
        <span className="flex items-center gap-2 font-medium text-foreground">
          <span className={cn('h-2 w-2 rounded-full', !q.ok ? 'bg-danger' : q.paused ? 'bg-warning' : 'bg-success')} aria-hidden="true" />
          {q.name}{q.paused ? <Pill tone="warn">Paused</Pill> : null}
        </span>
      ),
    },
    { key: 'waiting', header: 'Waiting', align: 'right', cell: (q) => (q.ok ? count(q.waiting) : <span className="text-danger">Unreachable</span>) },
    { key: 'active', header: 'Running', align: 'right', cell: (q) => (q.ok ? count(q.active) : '') },
    { key: 'delayed', header: 'Delayed', align: 'right', hideBelow: 'md', cell: (q) => (q.ok ? count(q.delayed) : '') },
    { key: 'failed', header: 'Failed', align: 'right', cell: (q) => (q.ok ? <span className={q.failed ? 'font-medium text-danger' : ''}>{count(q.failed)}</span> : '') },
    { key: 'completed', header: 'Done (kept)', align: 'right', hideBelow: 'lg', cell: (q) => (q.ok ? count(q.completed) : '') },
  ];

  const errCols: Column<ErrRow>[] = [
    { key: 'at', header: 'When', width: '120px', cell: (e) => <span className="whitespace-nowrap text-muted-foreground" title={dateTime(e.at)}>{ago(e.at)}</span> },
    { key: 'status', header: 'Status', width: '80px', cell: (e) => <Pill tone="bad">{e.status}</Pill> },
    {
      key: 'path', header: 'Request',
      cell: (e) => (
        <div className="min-w-0">
          <p className="truncate font-mono text-[12px] text-foreground"><span className="text-muted-foreground">{e.method}</span> {e.path}</p>
          <p className="truncate text-[12px] text-muted-foreground">{e.name}: {e.message}</p>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageTitle eyebrow="Platform" title="System"
        description="Live health of the API this console talks to. Refreshes every 30 seconds."
        actions={<RefreshButton onClick={s.reload} loading={s.loading} />} />
      {s.error ? <Panel><ErrorState message={s.error} onRetry={s.reload} /></Panel> : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Health icon={<Server />} label="API" ok={d ? true : null} detail={d ? `Up ${duration(d.version.uptime_s)}` : undefined} />
            <Health icon={<Database />} label="Database" ok={d ? d.db.ok : null} detail={d ? (d.db.ok ? `${d.db.latency_ms} ms` : d.db.error) : undefined} />
            <Health icon={<Layers />} label="Redis and queues" ok={d ? d.redis.ok : null}
              detail={d ? `${d.queues.filter((q) => q.ok).length} of ${d.queues.length} reachable` : undefined} />
            <Health icon={<XCircle />} label="Server errors" ok={d ? d.errors.length === 0 : null}
              detail={d ? (d.errors.length ? `${d.errors.length} since start · last ${ago(d.errors[0].at)}` : 'None since start') : undefined} />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Panel title="Job queues" className="xl:col-span-2" flush>
              <DataTable columns={queueCols} rows={d?.queues} rowKey={(q) => q.name} loading={s.loading} minWidth={520} />
            </Panel>
            <Panel title="Deployed version" actions={<GitCommit className="h-4 w-4 text-muted-foreground" />}>
              {d ? (
                <KeyValues columns={1} items={[
                  { label: 'Environment', value: <span className="capitalize">{d.version.environment}</span> },
                  { label: 'Commit', value: d.version.commit ? <CopyText value={d.version.commit} label={d.version.commit.slice(0, 7)} /> : 'Not reported' },
                  { label: 'Message', value: d.version.commit_message ?? '—' },
                  { label: 'Branch', value: d.version.branch ?? '—' },
                  { label: 'Started', value: dateTime(d.version.started_at) },
                  { label: 'Latest migration', value: <span className="break-all font-mono text-[12px]">{d.version.latest_migration ?? '—'}</span> },
                  { label: 'Node', value: d.version.node },
                ]} />
              ) : <div className="flex flex-col gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-8" />)}</div>}
            </Panel>
          </div>

          <Panel title="Recent server errors" description="The last 50 requests that failed with a 5xx since this API instance started. IDs in paths are masked." flush>
            <DataTable columns={errCols} rows={d?.errors} rowKey={(e) => `${e.at}${e.path}`} loading={s.loading} minWidth={560}
              empty={<Empty icon={<CheckCircle2 />} title="No server errors" description="Nothing has failed since this instance started." />} />
          </Panel>
        </div>
      )}
    </Page>
  );
}

function Health({ icon, label, ok, detail }: { icon: React.ReactNode; label: string; ok: boolean | null; detail?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-border bg-card px-5 py-4 shadow-card">
      <span className={cn('flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg [&_svg]:h-5 [&_svg]:w-5',
        ok === null ? 'bg-muted text-muted-foreground' : ok ? 'bg-success-light text-success' : 'bg-danger-light text-danger')}>{icon}</span>
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground">{label}
          {ok === null ? null : <span className={cn('text-[12px] font-semibold', ok ? 'text-success' : 'text-danger')}>{ok ? 'Healthy' : 'Needs a look'}</span>}
        </p>
        {ok === null ? <div className="skeleton mt-1 h-4 w-24" /> : (
          <p className="mt-0.5 truncate text-sm font-medium text-foreground" title={typeof detail === 'string' ? detail : undefined}>{detail ?? '—'}</p>
        )}
      </div>
    </div>
  );
}
