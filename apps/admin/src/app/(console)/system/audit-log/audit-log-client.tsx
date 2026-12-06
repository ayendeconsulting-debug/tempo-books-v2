'use client';

import * as React from 'react';
import Link from 'next/link';
import { ScrollText } from 'lucide-react';
import { useApi, withQuery } from '@/lib/api';
import { ago, dateTime } from '@/lib/format';
import type { Paged } from '@/lib/types';
import { type Column, DataTable, Empty, Page, PageTitle, Pagination, Panel, Pill, RefreshButton, SearchInput, useDebounced } from '@/components/kit';

interface AuditRow {
  id: string; admin_user_id: string; admin_email: string | null; action: string; method: string; path: string;
  target_id: string | null; details: Record<string, unknown> | null; status_code: number | null; success: boolean; ip: string | null; created_at: string;
}

/** Phase 40.7 — every data-changing action taken in the admin console. Read only. */
export function AuditLogClient() {
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState<string | null>(null);
  const dq = useDebounced(q);
  React.useEffect(() => { setPage(1); }, [dq]);
  const list = useApi<Paged<AuditRow>>(withQuery('admin/console/audit-log', { q: dq, page, pageSize: 50 }));

  const columns: Column<AuditRow>[] = [
    { key: 'when', header: 'When', width: '140px', cell: (r) => <span className="whitespace-nowrap text-muted-foreground" title={dateTime(r.created_at)}>{ago(r.created_at)}</span> },
    { key: 'admin', header: 'Admin', hideBelow: 'md', cell: (r) => <span className="truncate text-foreground">{r.admin_email ?? r.admin_user_id}</span> },
    {
      key: 'action', header: 'Action',
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-mono text-[13px] font-medium text-foreground">{r.action}</p>
          <p className="truncate font-mono text-[12px] text-muted-foreground">{r.method} /{r.path.replace(/^\//, '')}</p>
        </div>
      ),
    },
    {
      key: 'target', header: 'Target', hideBelow: 'lg',
      cell: (r) => (r.target_id && /^[0-9a-f-]{36}$/i.test(r.target_id) && r.path.includes('businesses')
        ? <Link href={`/customers/${r.target_id}`} onClick={(e) => e.stopPropagation()} className="font-mono text-[12px] text-primary hover:underline">{r.target_id.slice(0, 8)}…</Link>
        : <span className="font-mono text-[12px] text-muted-foreground">{r.target_id ? `${r.target_id.slice(0, 12)}${r.target_id.length > 12 ? '…' : ''}` : '—'}</span>),
    },
    { key: 'result', header: 'Result', align: 'right', cell: (r) => <Pill tone={r.success ? 'good' : 'bad'}>{r.status_code ?? (r.success ? 'OK' : 'Failed')}</Pill> },
  ];

  return (
    <Page>
      <PageTitle eyebrow="Platform" title="Admin audit log"
        description="Every change made from this console, who made it and whether it worked. Entries cannot be edited or deleted."
        actions={<RefreshButton onClick={list.reload} loading={list.loading} />} />
      <Panel flush>
        <div className="flex justify-end border-b border-border px-5 py-4">
          <SearchInput value={q} onChange={setQ} placeholder="Action, path or exact id" />
        </div>
        <DataTable columns={columns} rows={list.data?.rows} rowKey={(r) => r.id} loading={list.loading} error={list.error} onRetry={list.reload}
          onRowClick={(r) => setOpen((o) => (o === r.id ? null : r.id))}
          expanded={(r) => (open === r.id ? (
            <div className="grid gap-4 rounded-lg border border-border bg-card p-4 text-[13px] md:grid-cols-[220px_1fr]">
              <div className="flex flex-col gap-2 text-muted-foreground">
                <span>{dateTime(r.created_at)}</span>
                <span className="break-all">{r.admin_email ?? r.admin_user_id}</span>
                <span>IP {r.ip ?? '—'}</span>
              </div>
              <pre className="max-h-64 overflow-auto font-mono text-[12px] text-foreground">{r.details ? JSON.stringify(r.details, null, 2) : 'No details recorded.'}</pre>
            </div>
          ) : null)}
          empty={<Empty icon={<ScrollText />} title="No admin actions yet" description="Changes made in this console appear here." />} />
        {list.data && list.data.total > list.data.pageSize ? (
          <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />
        ) : null}
      </Panel>
    </Page>
  );
}
