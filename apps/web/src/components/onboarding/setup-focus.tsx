'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { useSetupStep } from '@/hooks/use-setup-step';

/**
 * Phase 40.10 — wraps the part of a screen a checklist step points at. When
 * the page is opened with ?setup=<step>, it scrolls into view and is
 * outlined for a few seconds, so the person lands on the right panel.
 */
export function SetupFocus({ steps, id, className, children }: { steps: string[]; id?: string; className?: string; children: React.ReactNode }) {
  const setup = useSetupStep();
  const match = !!setup && steps.includes(setup);
  const ref = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState(match);

  useEffect(() => {
    if (!match) return;
    const t1 = setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    const t2 = setTimeout(() => setLit(false), 4000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [match]);

  return (
    <div id={id} ref={ref} className={cn('scroll-mt-4 rounded-xl transition-shadow duration-700', lit && 'ring-2 ring-accent-teal ring-offset-2 ring-offset-background', className)}>
      {children}
    </div>
  );
}
