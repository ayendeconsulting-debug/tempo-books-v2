'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Eye, FlaskConical, Loader2, X } from 'lucide-react';
import { Button } from '@tempo/ui/button';
import { Card } from '@tempo/ui/card';
import { toastError, toastSuccess } from '@/lib/toast';
import { setSampleMode } from '@/lib/onboarding-actions';
import { notifySetupChanged } from './setup-checklist';

/**
 * Phase 40.10 — the banner on every screen that shows sample numbers.
 * Sample data is never stored: clearing only flips the switch.
 */
export function SampleBanner({ name }: { name?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function clear() {
    start(async () => {
      const r = await setSampleMode(false);
      if (!r.success) { toastError('Could not clear sample data', r.error); return; }
      toastSuccess('Sample data cleared', 'You are back to your own numbers.');
      notifySetupChanged();
      router.refresh();
    });
  }

  return (
    <div role="status" className="mb-4 flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning-light px-4 py-3 sm:flex-row sm:items-center">
      <Eye className="hidden h-5 w-5 shrink-0 text-warning sm:block" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">You&apos;re looking at sample data</p>
        <p className="text-xs text-muted-foreground">
          {name ? `${name} is an example business. ` : ''}None of it is yours, and it never appears in your real reports, exports or taxes.
        </p>
      </div>
      <div className="flex gap-2">
        <Button asChild variant="outline" size="sm" className="min-h-10 flex-1 sm:flex-none">
          <Link href="/banks?setup=connect_bank">Connect my bank</Link>
        </Button>
        <Button size="sm" onClick={clear} disabled={pending} className="min-h-10 flex-1 sm:flex-none">
          {pending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <X className="mr-1 h-4 w-4" />}Clear sample data
        </Button>
      </div>
    </div>
  );
}

/** Before a bank is connected: try Tempo with an example business first. */
export function SampleDataOffer({ planLabel }: { planLabel: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function show() {
    start(async () => {
      const r = await setSampleMode(true);
      if (!r.success) { toastError('Could not show sample data', r.error); return; }
      notifySetupChanged();
      router.refresh();
    });
  }

  return (
    <Card className="flex h-full flex-col gap-3 p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-teal-muted text-accent-teal" aria-hidden="true">
          <FlaskConical className="h-4 w-4" />
        </span>
        <h2 className="text-sm font-semibold text-foreground">Not ready to connect your bank?</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        See how Tempo works with a realistic example {planLabel === 'Basic' ? 'household' : 'business'}: Home, Autopilot and reports filled in.
        Clear it with one click; it never mixes with your own numbers.
      </p>
      <div className="mt-auto">
        <Button variant="outline" onClick={show} disabled={pending} className="min-h-10 w-full sm:w-auto">
          {pending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Eye className="mr-1 h-4 w-4" />}Show me with sample data
        </Button>
      </div>
    </Card>
  );
}
