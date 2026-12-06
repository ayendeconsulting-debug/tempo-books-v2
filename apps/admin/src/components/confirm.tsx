'use client';

import * as React from 'react';
import { Loader2, TriangleAlert } from 'lucide-react';
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@tempo/ui/alert-dialog';
import { Button } from '@tempo/ui/button';
import { cn } from '@tempo/ui/utils';
import { inputCls } from './kit';

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  /** Summary lines shown in a box (recipients, totals...). */
  details?: { label: string; value: React.ReactNode }[];
  confirmLabel?: string;
  destructive?: boolean;
  /** The admin must type this word to enable the button (sends, bulk actions). */
  typeToConfirm?: string;
}

interface Pending extends ConfirmOptions {
  run: () => Promise<unknown> | unknown;
}

const ConfirmContext = React.createContext<(o: ConfirmOptions, run: () => Promise<unknown> | unknown) => void>(() => {});

/**
 * Phase 40.7 — every campaign send, bulk action and destructive action in
 * the console goes through this dialog. `confirm(options, action)` runs the
 * action only after the admin confirms; the dialog stays open while it runs.
 */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [typed, setTyped] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const open = React.useCallback((o: ConfirmOptions, run: () => Promise<unknown> | unknown) => {
    setTyped('');
    setPending({ ...o, run });
  }, []);

  const needed = pending?.typeToConfirm;
  const ready = !needed || typed.trim().toLowerCase() === needed.toLowerCase();

  async function go() {
    if (!pending || !ready) return;
    setBusy(true);
    try {
      await pending.run();
      setPending(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmContext.Provider value={open}>
      {children}
      <AlertDialog open={!!pending} onOpenChange={(o) => { if (!o && !busy) setPending(null); }}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <div className="flex items-start gap-3">
              <span className={cn('mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg',
                pending?.destructive ? 'bg-danger-light text-danger' : 'bg-primary-light text-primary')}>
                <TriangleAlert className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <AlertDialogTitle>{pending?.title}</AlertDialogTitle>
                {pending?.description ? <AlertDialogDescription className="mt-1.5">{pending.description}</AlertDialogDescription> : null}
              </div>
            </div>
          </AlertDialogHeader>
          {pending?.details?.length ? (
            <dl className="mt-4 divide-y divide-border rounded-lg border border-border bg-muted/40 text-sm">
              {pending.details.map((d) => (
                <div key={d.label} className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                  <dt className="text-muted-foreground">{d.label}</dt>
                  <dd className="text-right font-medium text-foreground">{d.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {needed ? (
            <label className="mt-4 flex flex-col gap-1.5">
              <span className="text-[13px] text-muted-foreground">Type <span className="font-mono font-semibold text-foreground">{needed}</span> to confirm</span>
              <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} className={inputCls}
                onKeyDown={(e) => { if (e.key === 'Enter') void go(); }} aria-label={`Type ${needed} to confirm`} />
            </label>
          ) : null}
          <AlertDialogFooter className="mt-6">
            <Button variant="outline" onClick={() => setPending(null)} disabled={busy}>Cancel</Button>
            <Button variant={pending?.destructive ? 'destructive' : 'default'} onClick={() => void go()} disabled={!ready || busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {pending?.confirmLabel ?? 'Confirm'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return React.useContext(ConfirmContext);
}
