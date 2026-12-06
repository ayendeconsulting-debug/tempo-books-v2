'use client';

import { Rocket } from 'lucide-react';
import { useApi, withQuery } from '@/lib/api';
import { count, pct } from '@/lib/format';
import { BarList } from '@/components/charts';
import { ErrorState, Panel, PlanPill, Stat, StatGrid } from '@/components/kit';

interface Activation {
  window_days: number;
  eligible: number;
  activated_within_window: number;
  rate: number | null;
  median_hours: number | null;
  by_plan: { plan: string; eligible: number; activated: number; rate: number | null; definition: string }[];
  funnel: { plan: string; businesses: number; steps: { id: string; title: string; optional: boolean; done: number; pct: number }[] }[];
}

function duration(hours: number | null | undefined): string {
  if (hours === null || hours === undefined) return '—';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.round(hours * 10) / 10} h`;
  return `${Math.round((hours / 24) * 10) / 10} days`;
}

/**
 * Phase 40.10 — activation on the Overview: rate (within 7 days), median
 * time to activate, and where new customers stop on the checklist.
 * Basic activates by setting a budget; Pro and Business by posting their
 * first transactions. Comp, demo and unpaid businesses are left out.
 */
export function ActivationPanel({ range, rangeLabel }: { range: string; rangeLabel?: string }) {
  const q = useApi<Activation>(withQuery('admin/console/activation', { range }));
  const d = q.data;
  const loading = q.loading && !d;
  if (q.error) return <Panel title="Activation"><ErrorState message={q.error} onRetry={q.reload} /></Panel>;

  return (
    <div className="flex flex-col gap-6">
      <StatGrid>
        <Stat label="Activation rate" icon={<Rocket />} loading={loading}
          value={d?.rate === null || d?.rate === undefined ? '—' : pct(d.rate)}
          note={d ? `${count(d.activated_within_window)} of ${count(d.eligible)} activated within ${d.window_days} days` : undefined}
          tone={d && d.rate !== null && d.rate < 40 ? 'warn' : 'good'} />
        <Stat label="Median time to activate" loading={loading} value={duration(d?.median_hours)} note={`Sign-ups, ${rangeLabel ?? range}`} />
        {(d?.by_plan ?? []).slice(0, 2).map((p) => (
          <Stat key={p.plan} label={`${p.plan[0].toUpperCase()}${p.plan.slice(1)} activation`} loading={loading}
            value={p.rate === null ? '—' : pct(p.rate)} note={`${p.definition} · ${count(p.activated)} of ${count(p.eligible)}`} />
        ))}
      </StatGrid>
      <Panel title="Getting started drop-off" description={`How many new businesses finished each checklist step, ${rangeLabel ?? range}`}>
        {loading ? <div className="skeleton h-40 w-full" /> : (
          <div className="grid gap-6 lg:grid-cols-3">
            {(d?.funnel ?? []).map((f) => (
              <div key={f.plan}>
                <div className="mb-3 flex items-center gap-2">
                  <PlanPill plan={f.plan} />
                  <span className="text-[12px] text-muted-foreground">{count(f.businesses)} {f.businesses === 1 ? 'business' : 'businesses'}</span>
                </div>
                <BarList
                  items={f.steps.map((s) => ({ label: s.optional ? `${s.title} (optional)` : s.title, value: s.pct, sub: `${count(s.done)}`, tone: s.optional ? 'muted' : 'primary' }))}
                  format={(v) => `${v}%`}
                  plainLabels
                />
              </div>
            ))}
          </div>
        )}
        {d && d.by_plan.length > 2 ? (
          <p className="mt-4 text-[12px] text-muted-foreground">
            Business activation: {d.by_plan[2].rate === null ? '—' : pct(d.by_plan[2].rate)} ({count(d.by_plan[2].activated)} of {count(d.by_plan[2].eligible)}).
            Activated = Basic: budget set; Pro and Business: first transactions posted. The rate counts businesses at least 7 days old.
          </p>
        ) : null}
      </Panel>
    </div>
  );
}
