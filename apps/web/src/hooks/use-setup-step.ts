'use client';

import { useSearchParams } from 'next/navigation';

/**
 * Phase 40.10 — the getting started checklist deep-links with ?setup=<step>.
 * Screens read it to open the right panel on arrival.
 */
export function useSetupStep(): string | null {
  return useSearchParams().get('setup');
}

/** True when the page was opened from the checklist for one of these steps. */
export function useOpenedFor(...steps: string[]): boolean {
  const s = useSetupStep();
  return !!s && steps.includes(s);
}
