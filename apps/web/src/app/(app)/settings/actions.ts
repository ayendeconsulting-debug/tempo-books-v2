'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';

export async function getBusinessSettings() {
  try {
    return await api('/businesses/me', { method: 'GET' });
  } catch {
    return null;
  }
}

export async function updateBusinessSettings(data: {
  name?: string;
  fiscal_year_end?: string;
  currency_code?: string;
  settings?: Record<string, any>;
}) {
  try {
    await api('/businesses/me', { method: 'PATCH', body: JSON.stringify(data) });
    revalidatePath('/settings');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function verifyAccountingIntegrity() {
  try {
    const result = await api('/ledger/verify', { method: 'GET' });
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getCurrencyRates(base: string) {
  try {
    const result = await api<{
      base: string;
      rates: Record<string, number>;
      supported_currencies: string[];
    }>(`/currency/rates?base=${base}`);
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getSubscriptionStatus() {
  try {
    const result = await api('/billing/subscription', { method: 'GET' });
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function createPortalSession() {
  try {
    const result = await api<{ url: string }>('/billing/create-portal-session', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return { success: true, url: result.url };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

// ── Phase 40.3: plan changes ──────────────────────────────────────────────

type Result<T = unknown> = { success: true; data: T } | { success: false; error: string };

async function call<T>(path: string, init: RequestInit = { method: 'POST', body: '{}' }): Promise<Result<T>> {
  try {
    const data = await api<T>(path, init);
    if (init.method !== 'GET') revalidatePath('/settings');
    return { success: true, data };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/** Upgrades apply now (prorated). Downgrades apply at the end of the period. A first purchase returns a Checkout url. */
export async function changePlan(plan: 'basic' | 'pro' | 'business', billing_cycle: 'monthly' | 'annual') {
  return call<{ url?: string }>('/billing/create-checkout-session', {
    method: 'POST',
    body: JSON.stringify({ plan, billing_cycle, cancel_path: '/settings' }),
  });
}

export async function cancelScheduledChange() {
  return call('/billing/cancel-scheduled-change');
}

export async function cancelSubscription() {
  return call('/billing/cancel');
}

export async function resumeSubscription() {
  return call('/billing/resume');
}

// ── Phase 40.3: team (invite your accountant) ─────────────────────────────

export async function getTeam() {
  return call<import('@/components/settings/team-section').TeamView>('/team', { method: 'GET' });
}

/** Phase 40.9 D: the business's own referral link and progress. */
export async function getMyReferral() {
  return call<import('@/components/settings/referral-section').MyReferral>('/referrals/me', { method: 'GET' });
}

export async function inviteTeamMember(email: string, role: 'accountant' | 'viewer', access_expires_at?: string | null) {
  return call('/team/invite', { method: 'POST', body: JSON.stringify({ email, role, access_expires_at: access_expires_at || null }) });
}

export async function resendTeamInvite(id: string) {
  return call(`/team/${id}/resend`);
}

export async function revokeTeamInvite(id: string) {
  return call(`/team/${id}/revoke`);
}

export async function removeTeamMember(id: string) {
  return call(`/team/${id}`, { method: 'DELETE' });
}

export async function setTeamExpiry(id: string, access_expires_at: string | null) {
  return call(`/team/${id}/expiry`, { method: 'PATCH', body: JSON.stringify({ access_expires_at }) });
}

// ── Phase 9: Tax Settings ─────────────────────────────────────────────────

export async function getProvinces() {
  try {
    const result = await api<Array<{
      id: string;
      province_code: string;
      province_name: string;
      hst_rate: number | null;
      gst_rate: number;
      is_hst_province: boolean;
    }>>('/tax/provinces');
    return { success: true, data: result };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateTaxSettings(data: {
  province_code?: string;
  hst_registration_number?: string;
  hst_reporting_frequency?: 'monthly' | 'quarterly' | 'annual';
}) {
  try {
    await api('/businesses/me/tax-settings', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    revalidatePath('/settings');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}
