'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, useTransition } from 'react';
import { ArrowRight, Check, Copy, Gift, Loader2, PartyPopper, X } from 'lucide-react';
import type { SetupProgress, SetupStepState } from '@tempo/core';
import { Button } from '@tempo/ui/button';
import { Card } from '@tempo/ui/card';
import { cn } from '@/lib/utils';
import { toastError, toastSuccess } from '@/lib/toast';
import { finishSetup, getSetupProgress, setChecklistHidden } from '@/lib/onboarding-actions';

/** Fire after any action that may complete a step; the checklist refetches. */
export const SETUP_CHANGED_EVENT = 'tempo:setup-changed';
export function notifySetupChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SETUP_CHANGED_EVENT));
}

interface Referral { url: string; friend_discount_pct: number }

/**
 * Phase 40.10 — the getting started checklist (top of Home).
 * Steps tick themselves from real data: the card refetches when the page
 * regains focus, when the tab becomes visible and after setup changes, so
 * nobody has to refresh. No pop-up tour: just this card.
 */
export function SetupChecklist({ initial, referral }: { initial: SetupProgress | null; referral: Referral | null }) {
  const [progress, setProgress] = useState<SetupProgress | null>(initial);
  const [pending, start] = useTransition();

  const refresh = useCallback(async () => {
    const p = await getSetupProgress();
    if (p) setProgress(p);
  }, []);

  // A fresh server render (router.refresh) brings new data: adopt it.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) { setSeen(initial); setProgress(initial); }

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('focus', refresh);
    window.addEventListener(SETUP_CHANGED_EVENT, refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener(SETUP_CHANGED_EVENT, refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  if (!progress || progress.finished || progress.hidden) return null;

  function hide() {
    start(async () => {
      const r = await setChecklistHidden(true);
      if (!r.success) { toastError('Could not hide the checklist', r.error); return; }
      setProgress((p) => (p ? { ...p, hidden: true } : p));
      toastSuccess('Checklist hidden', 'Bring it back any time from Settings, Help.');
    });
  }

  function finish() {
    start(async () => {
      const r = await finishSetup();
      if (!r.success) { toastError('Could not close the checklist', r.error); return; }
      setProgress((p) => (p ? { ...p, finished: true } : p));
    });
  }

  if (progress.complete) return <AllSet referral={referral} onDone={finish} busy={pending} />;

  const doneAll = progress.steps.filter((s) => s.done).length;
  const next = progress.steps.find((s) => s.id === progress.next) ?? null;

  return (
    <Card className="mb-4 overflow-hidden" aria-labelledby="setup-title">
      <div className="flex items-start gap-4 border-b border-border px-4 py-4 sm:px-5">
        <ProgressRing done={doneAll} total={progress.steps.length} />
        <div className="min-w-0 flex-1">
          <h2 id="setup-title" className="text-base font-semibold text-foreground">Get set up in about 10 minutes</h2>
          {next && (
            <p className="mt-0.5 truncate text-sm text-muted-foreground">
              Next up: <span className="font-medium text-foreground">{next.title}</span>
            </p>
          )}
        </div>
        <button type="button" onClick={hide} disabled={pending}
          className="-mr-2 -mt-1 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Hide the getting started checklist">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
        </button>
      </div>
      <ol className="divide-y divide-border">
        {progress.steps.map((s) => <StepRow key={s.id} step={s} isNext={s.id === progress.next} />)}
      </ol>
    </Card>
  );
}

function StepRow({ step, isNext }: { step: SetupStepState; isNext: boolean }) {
  return (
    <li className={cn('flex items-center gap-3 px-4 py-3 sm:px-5', isNext && 'bg-accent-teal-muted/50')}>
      <span aria-hidden="true"
        className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
          step.done ? 'border-accent-teal bg-accent-teal text-primary-foreground' : 'border-border bg-card')}>
        {step.done ? <Check className="h-3.5 w-3.5" /> : null}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm font-medium', step.done ? 'text-muted-foreground line-through decoration-muted-foreground/40' : 'text-foreground')}>
          {step.title}
          {step.optional && !step.done ? <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground no-underline">Optional</span> : null}
          <span className="sr-only">{step.done ? ' (done)' : ' (to do)'}</span>
        </p>
        {!step.done && <p className="mt-0.5 text-xs text-muted-foreground">{step.subtitle}</p>}
      </div>
      {!step.done && (
        <Button asChild size="sm" variant={isNext ? 'default' : 'outline'} className="min-h-10 shrink-0">
          <Link href={step.href}>
            <span className="hidden sm:inline">{step.cta}</span>
            <span className="sm:hidden">{isNext ? 'Start' : 'Go'}</span>
            <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      )}
    </li>
  );
}

/** A small progress ring with "2/7" in the middle. */
export function ProgressRing({ done, total, size = 52 }: { done: number; total: number; size?: number }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const frac = total ? done / total : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${done} of ${total} steps done`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={5} className="stroke-muted" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={5} strokeLinecap="round"
          className="stroke-accent-teal transition-[stroke-dashoffset] duration-700"
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold tabular-nums text-foreground">{done}/{total}</span>
    </div>
  );
}

/** The "You're all set" moment: offers the Refer a friend link, then the card goes for good. */
function AllSet({ referral, onDone, busy }: { referral: Referral | null; onDone: () => void; busy: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (!referral) return;
    try {
      await navigator.clipboard.writeText(referral.url);
      setCopied(true);
      toastSuccess('Link copied');
    } catch {
      toastError('Could not copy', 'Select the link and copy it instead.');
    }
  }
  return (
    <Card className="mb-4 px-4 py-5 sm:px-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-teal-muted text-accent-teal" aria-hidden="true">
          <PartyPopper className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-foreground">You&apos;re all set</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Your books now keep themselves up to date.
            {referral ? <> Know someone who&apos;d like this? Your friend gets <strong className="text-foreground">{referral.friend_discount_pct}% off</strong> their first month.</> : null}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          {referral && (
            <Button variant="outline" onClick={copy} className="min-h-10">
              {copied ? <Check className="mr-1 h-4 w-4" /> : <Gift className="mr-1 h-4 w-4" />}
              {copied ? 'Copied' : 'Copy referral link'}
              {!copied && <Copy className="ml-1 h-3.5 w-3.5 opacity-60" aria-hidden="true" />}
            </Button>
          )}
          <Button onClick={onDone} disabled={busy} className="min-h-10">
            {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}Done
          </Button>
        </div>
      </div>
    </Card>
  );
}
