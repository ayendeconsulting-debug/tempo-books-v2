'use client';

import { useEffect } from 'react';
import { markSetupVisit } from '@/lib/onboarding-actions';

const sent = new Set<string>();

/**
 * Phase 40.10 — for "visit" checklist steps (check your chart of accounts,
 * see your tax set-aside): opening the screen completes the step.
 */
export function SetupVisit({ step }: { step: 'check_chart' | 'tax_estimate' }) {
  useEffect(() => {
    if (sent.has(step)) return;
    sent.add(step);
    void markSetupVisit(step);
  }, [step]);
  return null;
}
