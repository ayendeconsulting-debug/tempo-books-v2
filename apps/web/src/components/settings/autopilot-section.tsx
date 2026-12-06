'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { AlertTriangle, Loader2, Rocket } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toastError, toastSuccess } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { useIsAdmin } from '@/hooks/use-role';
import { MODE_LABEL, money, type AutopilotMode, type AutopilotStats, type AutopilotSummary } from '@/lib/autopilot-types';
import { setAutopilotMode } from '@/app/(app)/transactions/autopilot-actions';

const MODE_HINT: Record<AutopilotMode, string> = {
  auto: 'Posts what it is sure of. Asks you about the rest.',
  suggest: 'Suggests an answer for each transaction. You confirm with one tap.',
  off: 'No suggestions. You sort everything yourself.',
};

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-bold tabular-nums text-foreground">{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Phase 40.8 — Autopilot in Settings: mode, automation %, learning progress, weekly summary. */
export function AutopilotSection({ stats, summary }: { stats: AutopilotStats | null; summary: AutopilotSummary | null }) {
  const isAdmin = useIsAdmin();
  const [mode, setMode] = useState<AutopilotMode>(stats?.settings.mode ?? 'auto');
  const [pending, start] = useTransition();
  if (!stats) return null;

  const { learning } = stats;
  const pausedReason = mode === stats.settings.mode ? stats.settings.paused_reason : null;

  function choose(next: AutopilotMode) {
    if (next === mode) return;
    const prev = mode;
    setMode(next);
    start(async () => {
      const r = await setAutopilotMode(next);
      if (r.success) toastSuccess(`Autopilot: ${MODE_LABEL[next]}`);
      else { setMode(prev); toastError('Could not change Autopilot', r.error); }
    });
  }

  return (
    <Card id="autopilot">
      <CardHeader className="flex-row items-center gap-2 pb-4">
        <Rocket className="h-4 w-4 text-muted-foreground" /><CardTitle>Autopilot</CardTitle>
        {pending && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Autopilot sorts and posts your bank transactions. It learns from every confirmation and correction, and never
          posts first-time merchants, amounts over $2,500, or anything in a locked period without you.
        </p>

        {pausedReason && (
          <div className="flex items-start gap-2 rounded-lg border border-warning/20 bg-warning-light px-3 py-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <p className="text-xs text-warning">{pausedReason}</p>
          </div>
        )}

        <div role="radiogroup" aria-label="Autopilot mode" className="grid gap-2 sm:grid-cols-3">
          {(['auto', 'suggest', 'off'] as AutopilotMode[]).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} disabled={!isAdmin || pending} onClick={() => choose(m)}
              className={cn('flex min-h-12 flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors',
                mode === m ? 'border-accent-teal bg-accent-teal-muted' : 'border-border hover:bg-muted',
                (!isAdmin || pending) && 'cursor-not-allowed opacity-70')}>
              <span className="text-sm font-semibold text-foreground">{MODE_LABEL[m]}</span>
              <span className="text-xs text-muted-foreground">{MODE_HINT[m]}</span>
            </button>
          ))}
        </div>

        {mode === 'auto' && !learning.done && (
          <div>
            <p className="mb-1 text-xs text-muted-foreground">
              Learning your books: {learning.confirmations} of {learning.needed} confirmations. Until then Autopilot suggests and you confirm.
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-accent-teal" style={{ width: `${Math.min(100, (learning.confirmations / learning.needed) * 100)}%` }} />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Automated" value={stats.automation_pct === null ? '—' : `${stats.automation_pct}%`} hint="last 30 days" />
          <Stat label="Corrected" value={stats.correction_pct === null ? '—' : `${stats.correction_pct}%`} hint="last 30 days" />
          <Stat label="Waiting" value={String(stats.waiting)} />
          <Stat label="Merchants known" value={String(stats.merchants_known)} />
        </div>

        {summary && (summary.auto_posted > 0 || summary.new_rules.length > 0) && (
          <div className="rounded-lg border border-border px-3 py-3">
            <p className="mb-2 text-sm font-semibold text-foreground">This week</p>
            <p className="text-sm text-muted-foreground">
              Autopilot posted {summary.auto_posted}, you confirmed {summary.confirmed}
              {summary.corrected ? ` and corrected ${summary.corrected}` : ''}. {summary.waiting} waiting.
            </p>
            {summary.top_merchants.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1">
                {summary.top_merchants.map((t) => (
                  <li key={t.merchant} className="flex justify-between gap-3 text-xs text-muted-foreground">
                    <span className="truncate">{t.merchant} · {t.count}×</span>
                    <span className="shrink-0 tabular-nums">{money(t.total)}</span>
                  </li>
                ))}
              </ul>
            )}
            {summary.new_rules.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-medium text-foreground">New rules Autopilot made for you</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {summary.new_rules.map((r) => (
                    <li key={r.id} className="text-xs text-muted-foreground">When {r.when} → {r.then}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-3 text-sm">
          <Link href="/rules" className="font-medium text-accent-teal underline-offset-2 hover:underline">Sorting rules ({stats.rules})</Link>
          <Link href="/banks" className="font-medium text-accent-teal underline-offset-2 hover:underline">Bank accounts</Link>
        </div>
      </CardContent>
    </Card>
  );
}
