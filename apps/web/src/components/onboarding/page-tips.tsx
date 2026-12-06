'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Lightbulb, X } from 'lucide-react';
import { PAGE_TIPS, tipPageFor, type TipPage } from '@tempo/core';
import { Button } from '@tempo/ui/button';
import { cn } from '@/lib/utils';
import { dismissPageTips, getDismissedTips } from '@/lib/onboarding-actions';

/** Dismissed pages for this person, loaded once per app session. */
let dismissedCache: Set<TipPage> | null = null;
let loading: Promise<Set<TipPage>> | null = null;
function loadDismissed(): Promise<Set<TipPage>> {
  if (dismissedCache) return Promise.resolve(dismissedCache);
  loading ??= getDismissedTips().then((pages) => (dismissedCache = new Set(pages)));
  return loading;
}
/** Settings, Help: "show page tips again" clears this. */
export function forgetDismissedTips() {
  dismissedCache = new Set();
  loading = null;
}

const CARD_W = 320;

/**
 * Phase 40.10 — first-visit page tips. Up to three short tips the first time
 * someone opens Transactions, Reports, Invoices, Taxes or Autopilot rules.
 * "Skip tips" or finishing them stores the dismissal for this person, so
 * they never show again on that page. Desktop: a small card anchored to the
 * thing it describes. Phone: a card above the bottom bar.
 */
export function PageTips() {
  const pathname = usePathname();
  const page = tipPageFor(pathname);
  const [show, setShow] = useState<TipPage | null>(null);
  const [index, setIndex] = useState(0);
  const [seenPage, setSeenPage] = useState(page);
  if (seenPage !== page) { setSeenPage(page); setShow(null); setIndex(0); }

  useEffect(() => {
    if (!page) return;
    let alive = true;
    // Wait a moment so the page (and the anchors) are on screen first.
    const t = setTimeout(() => {
      void loadDismissed().then((d) => { if (alive && !d.has(page)) setShow(page); });
    }, 700);
    return () => { alive = false; clearTimeout(t); };
  }, [page]);

  const close = useCallback(() => {
    if (!show) return;
    dismissedCache?.add(show);
    void dismissPageTips(show);
    setShow(null);
  }, [show]);

  if (!show) return null;
  const tips = PAGE_TIPS[show];
  const tip = tips[index];
  if (!tip) return null;
  const last = index === tips.length - 1;

  return (
    <TipCard anchor={tip.anchor} key={`${show}-${index}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-teal-muted text-accent-teal" aria-hidden="true">
          <Lightbulb className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Tip {index + 1} of {tips.length}</p>
          <p className="mt-0.5 text-sm font-semibold text-foreground">{tip.title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{tip.body}</p>
        </div>
        <button type="button" onClick={close} aria-label="Skip tips"
          className="-mr-2 -mt-2 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button type="button" onClick={close} className="min-h-10 px-1 text-sm font-medium text-muted-foreground hover:text-foreground">Skip tips</button>
        <Button size="sm" className="min-h-10" onClick={() => (last ? close() : setIndex((i) => i + 1))}>{last ? 'Got it' : 'Next'}</Button>
      </div>
    </TipCard>
  );
}

/** Desktop: fixed card below (or above) the anchor. Phone: fixed above the bottom bar. */
function TipCard({ anchor, children }: { anchor?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const place = useCallback(() => {
    if (typeof window === 'undefined' || window.innerWidth < 768) { setPos(null); return; }
    const el = anchor ? document.querySelector(anchor) : null;
    const card = ref.current;
    const h = card?.offsetHeight ?? 160;
    const r = el?.getBoundingClientRect();
    if (!r || r.width === 0 || r.bottom < 56 || r.top > window.innerHeight) {
      setPos({ top: 72, left: window.innerWidth - CARD_W - 24 }); // under the header, right side
      return;
    }
    const left = Math.min(Math.max(16, r.left), window.innerWidth - CARD_W - 16);
    const below = r.bottom + 10;
    const top = below + h < window.innerHeight - 16 ? below : Math.max(64, r.top - h - 10);
    setPos({ top, left });
  }, [anchor]);

  useLayoutEffect(() => {
    const frame = requestAnimationFrame(place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [place]);

  return (
    <div ref={ref} role="dialog" aria-label="Page tip" aria-live="polite"
      style={pos ? { top: pos.top, left: pos.left, width: CARD_W } : undefined}
      className={cn(
        'fixed z-40 rounded-xl border border-border bg-card p-4 shadow-lg',
        pos ? '' : 'inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:inset-x-auto md:bottom-auto md:right-6 md:top-[72px] md:w-80',
      )}>
      {children}
    </div>
  );
}
