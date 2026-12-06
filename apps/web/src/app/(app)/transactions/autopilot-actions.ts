'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import type {
  AutopilotMode, AutopilotReview, AutopilotRule, AutopilotSettings, AutopilotStats, AutopilotSummary,
  BankLink, Choice, ConfirmResult, RuleActions, RuleConditions,
} from '@/lib/autopilot-types';

type Result<T> = { success: true; data: T } | { success: false; error: string };

async function call<T>(path: string, init: RequestInit = { method: 'GET' }, paths: string[] = []): Promise<Result<T>> {
  try {
    const data = await api<T>(path, init);
    if (init.method && init.method !== 'GET') {
      for (const p of ['/transactions', '/dashboard', ...paths]) revalidatePath(p);
    }
    return { success: true, data };
  } catch (error: any) {
    return { success: false, error: error?.message ?? 'Something went wrong' };
  }
}

const post = (body: unknown = {}): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export async function getAutopilotReview() {
  return call<AutopilotReview>('/autopilot/review');
}
export async function getAutopilotStats() {
  return call<AutopilotStats>('/autopilot/stats');
}
export async function getAutopilotSummary() {
  return call<AutopilotSummary>('/autopilot/summary');
}
export async function setAutopilotMode(mode: AutopilotMode) {
  return call<AutopilotSettings>('/autopilot/settings', { method: 'PATCH', body: JSON.stringify({ mode }) }, ['/settings']);
}
export async function runAutopilot() {
  return call<{ processed: number; auto_posted: number; suggested: number; review: number }>('/autopilot/run', post());
}
export async function confirmTransaction(id: string, choice?: Choice) {
  return call<ConfirmResult>(`/autopilot/${id}/confirm`, post(choice ? { choice } : {}));
}
export async function confirmMany(ids: string[]) {
  return call<{ done: number; failed: number; errors: string[] }>('/autopilot/bulk-confirm', post({ ids }));
}
export async function applyToSimilar(id: string, choice: Choice, ids?: string[]) {
  return call<{ done: number; failed: number; errors: string[] }>(`/autopilot/${id}/apply-similar`, post({ choice, ids }));
}
export async function undoAutopilot(id: string) {
  return call<{ ok: true; reversal_id: string | null }>(`/autopilot/${id}/undo`, post());
}
export async function alwaysDoThis(merchant_key: string, merchant: string, choice: Choice) {
  return call<AutopilotRule>('/autopilot/rules/from-merchant', post({ merchant_key, merchant, choice }), ['/rules']);
}
export async function getRules() {
  return call<AutopilotRule[]>('/autopilot/rules');
}
export async function createRule(input: { name?: string; conditions: RuleConditions; actions: RuleActions; priority?: number }) {
  return call<AutopilotRule>('/autopilot/rules', post(input), ['/rules']);
}
export async function updateRule(id: string, input: Partial<{ name: string; conditions: RuleConditions; actions: RuleActions; priority: number; is_active: boolean }>) {
  return call<AutopilotRule>(`/autopilot/rules/${id}`, { method: 'PATCH', body: JSON.stringify(input) }, ['/rules']);
}
export async function deleteRule(id: string) {
  return call<{ ok: true }>(`/autopilot/rules/${id}`, { method: 'DELETE' }, ['/rules']);
}
export async function getBankLinks() {
  return call<BankLink[]>('/autopilot/bank-links');
}
export async function setBankLink(id: string, ledger_account_id: string) {
  return call<BankLink[]>(`/autopilot/bank-links/${id}`, { method: 'PATCH', body: JSON.stringify({ ledger_account_id }) }, ['/banks']);
}
