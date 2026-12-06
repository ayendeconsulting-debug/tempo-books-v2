'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Metrics {
  targets: { automation_pct: number; correction_pct: number };
  automation_pct: number | null;
  correction_pct: number | null;
  totals: { auto: number; confirmed: number; corrected: number };
  businesses: { business_id: string; name: string; auto_posted: number; confirmed: number; corrected: number; automation_pct: number | null; correction_pct: number | null }[];
}

function Tile({ label, value, good, target }: { label: string; value: number | null; good: boolean | null; target: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('text-2xl font-bold tabular-nums', good === null ? 'text-foreground' : good ? 'text-success' : 'text-danger')}>
        {value === null ? '—' : `${value}%`}
      </p>
      <p className="text-xs text-muted-foreground">Target {target}</p>
    </div>
  );
}

/** Phase 40.8 — Autopilot across all businesses, last 30 days. */
export function AutopilotAdminClient() {
  const [data, setData] = useState<Metrics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/proxy/admin/autopilot')
      .then(async (r) => (r.ok ? setData(await r.json()) : setError(`Could not load (${r.status})`)))
      .catch(() => setError('Could not load'));
  }, []);

  if (error) return <p className="text-sm text-danger">{error}</p>;
  if (!data) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label="Automation rate" value={data.automation_pct} target={`${data.targets.automation_pct}%+`}
          good={data.automation_pct === null ? null : data.automation_pct >= data.targets.automation_pct} />
        <Tile label="Correction rate" value={data.correction_pct} target={`under ${data.targets.correction_pct}%`}
          good={data.correction_pct === null ? null : data.correction_pct < data.targets.correction_pct} />
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Last 30 days</p>
          <p className="text-sm text-foreground">{data.totals.auto} posted by Autopilot</p>
          <p className="text-sm text-foreground">{data.totals.confirmed} confirmed · {data.totals.corrected} corrected</p>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-table-header text-left text-xs text-table-header-text">
            <tr><th className="px-3 py-2">Business</th><th className="px-3 py-2 text-right">Auto</th><th className="px-3 py-2 text-right">Confirmed</th><th className="px-3 py-2 text-right">Corrected</th><th className="px-3 py-2 text-right">Automation</th><th className="px-3 py-2 text-right">Corrections</th></tr>
          </thead>
          <tbody>
            {data.businesses.map((b) => (
              <tr key={b.business_id} className="border-t border-border">
                <td className="px-3 py-2">{b.name}</td>
                <td className="px-3 py-2 text-right tabular-nums">{b.auto_posted}</td>
                <td className="px-3 py-2 text-right tabular-nums">{b.confirmed}</td>
                <td className="px-3 py-2 text-right tabular-nums">{b.corrected}</td>
                <td className="px-3 py-2 text-right tabular-nums">{b.automation_pct ?? '—'}%</td>
                <td className={cn('px-3 py-2 text-right tabular-nums', (b.correction_pct ?? 0) >= 3 && 'text-danger')}>{b.correction_pct ?? '—'}%</td>
              </tr>
            ))}
            {data.businesses.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">No Autopilot activity yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
