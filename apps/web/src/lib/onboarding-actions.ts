'use server';

import { revalidatePath } from 'next/cache';
import type { SampleBusiness, SetupProgress, TipPage } from '@tempo/core';
import { api, apiGet } from '@/lib/api';

/**
 * Phase 40.10 — getting started checklist, page tips and sample data.
 * Server Actions (server-side Clerk auth), usable from any client component.
 */

type Result<T> = { success: true; data: T } | { success: false; error: string };

async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try { return { success: true, data: await fn() }; } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Something went wrong.' };
  }
}

const post = <T,>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });

export async function getSetupProgress(): Promise<SetupProgress | null> {
  try { return await apiGet<SetupProgress | null>('/onboarding'); } catch { return null; }
}

export async function setChecklistHidden(hidden: boolean) {
  const r = await run(() => post<SetupProgress | null>('/onboarding/hidden', { on: hidden }));
  revalidatePath('/dashboard');
  return r;
}

export async function finishSetup() {
  const r = await run(() => post<SetupProgress | null>('/onboarding/finish'));
  revalidatePath('/dashboard');
  return r;
}

export async function markSetupVisit(step: string) {
  return run(() => post<SetupProgress | null>(`/onboarding/visit/${encodeURIComponent(step)}`));
}

export async function setSampleMode(on: boolean) {
  const r = await run(() => post<SetupProgress | null>('/onboarding/sample', { on }));
  revalidatePath('/', 'layout');
  return r;
}

/** The example business while sample mode is on; null means show real numbers. */
export async function getSampleData(): Promise<SampleBusiness | null> {
  try { return await apiGet<SampleBusiness | null>('/onboarding/sample'); } catch { return null; }
}

export async function getDismissedTips(): Promise<TipPage[]> {
  try { return await apiGet<TipPage[]>('/onboarding/tips'); } catch { return []; }
}

export async function dismissPageTips(page: TipPage) {
  return run(() => post<TipPage[]>(`/onboarding/tips/${page}/dismiss`));
}

export async function resetPageTips() {
  return run(() => post<TipPage[]>('/onboarding/tips/reset'));
}
