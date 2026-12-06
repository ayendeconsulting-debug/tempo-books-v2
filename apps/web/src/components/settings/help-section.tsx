'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { HelpCircle, ListChecks, Lightbulb, Loader2, Sparkles } from 'lucide-react';
import type { SetupProgress } from '@tempo/core';
import { Button } from '@tempo/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@tempo/ui/card';
import { toastError, toastSuccess } from '@/lib/toast';
import { resetPageTips, setChecklistHidden } from '@/lib/onboarding-actions';
import { forgetDismissedTips } from '@/components/onboarding/page-tips';
import { askTempo } from '@/components/onboarding/ask-tempo-card';

/**
 * Phase 40.10 — Settings, Help: bring back the getting started checklist
 * after hiding it, show page tips again, or ask Tempo.
 */
export function HelpSection({ progress }: { progress: SetupProgress | null }) {
  const router = useRouter();
  const [hidden, setHidden] = useState(!!progress?.hidden);
  const [pending, start] = useTransition();
  const [tipsBusy, startTips] = useTransition();
  const finished = !!progress?.finished;

  function toggleChecklist() {
    start(async () => {
      const r = await setChecklistHidden(!hidden);
      if (!r.success) { toastError('Could not change the checklist', r.error); return; }
      setHidden(!hidden);
      toastSuccess(hidden ? 'Checklist is back on Home' : 'Checklist hidden');
      router.refresh();
    });
  }

  function showTips() {
    startTips(async () => {
      const r = await resetPageTips();
      if (!r.success) { toastError('Could not reset tips', r.error); return; }
      forgetDismissedTips();
      toastSuccess('Page tips are back', 'You will see them the next time you open each page.');
    });
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2 pb-4"><HelpCircle className="w-4 h-4 text-muted-foreground" /><CardTitle>Help</CardTitle></CardHeader>
      <CardContent className="flex flex-col divide-y divide-border">
        {progress && (
          <div className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center">
            <ListChecks className="hidden h-5 w-5 shrink-0 text-accent-teal sm:block" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">Getting started checklist</p>
              <p className="text-xs text-muted-foreground">
                {finished ? 'You finished setup. Nice work.'
                  : `${progress.done} of ${progress.total} steps done. ${hidden ? 'Hidden from Home.' : 'Showing on Home.'}`}
              </p>
            </div>
            {!finished && (
              <div className="flex gap-2">
                {!hidden && <Button asChild variant="outline" size="sm" className="min-h-10"><Link href="/dashboard">Open</Link></Button>}
                <Button variant={hidden ? 'default' : 'outline'} size="sm" onClick={toggleChecklist} disabled={pending} className="min-h-10">
                  {pending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}{hidden ? 'Show on Home' : 'Hide'}
                </Button>
              </div>
            )}
          </div>
        )}
        <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
          <Lightbulb className="hidden h-5 w-5 shrink-0 text-accent-teal sm:block" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">Page tips</p>
            <p className="text-xs text-muted-foreground">Short tips the first time you open Transactions, Reports, Invoices, Taxes and Sorting rules.</p>
          </div>
          <Button variant="outline" size="sm" onClick={showTips} disabled={tipsBusy} className="min-h-10">
            {tipsBusy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}Show tips again
          </Button>
        </div>
        <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center">
          <Sparkles className="hidden h-5 w-5 shrink-0 text-accent-teal sm:block" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">Ask Tempo</p>
            <p className="text-xs text-muted-foreground">Ask anything in plain words. Press Ctrl K (Cmd K on a Mac) from any page.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => askTempo()} className="min-h-10">Ask a question</Button>
        </div>
      </CardContent>
    </Card>
  );
}
