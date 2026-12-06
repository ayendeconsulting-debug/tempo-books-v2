import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { AppShell } from '@/components/app-shell';
import { AlertBanner, AlertState } from '@/components/alert-banner';
import { BusinessMode } from '@/types';
import { isPlan, type Plan } from '@tempo/core';
import { featureForPath, canOpenPath } from '@/lib/page-features';
import { PlanUpgradePrompt } from '@/components/plan-upgrade-prompt';

const API_URL = process.env.API_URL || 'http://localhost:3005';

async function provisionBusiness(clerkOrgId: string, orgName: string): Promise<void> {
  try {
    const res = await fetch(`${API_URL}/businesses/provision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clerkOrgId, name: orgName }),
      cache: 'no-store',
    });
    if (!res.ok) {
      console.error('[provisionBusiness] Failed:', res.status, await res.text());
    }
  } catch (err) {
    console.error('[provisionBusiness] Error:', err);
  }
}

async function getMyBusiness(
  token: string,
): Promise<{ settings?: Record<string, unknown>; mode?: string; created_at?: string } | null> {
  try {
    const res = await fetch(`${API_URL}/businesses/me`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
    if (res.status === 451) {
      redirect('/legal/update');
    }
    if (!res.ok) return null;
    return res.json();
  } catch (err: any) {
    if (err?.digest?.startsWith('NEXT_REDIRECT')) throw err;
    return null;
  }
}

async function getSubscriptionStatus(token: string) {
  try {
    const res = await fetch(`${API_URL}/billing/subscription`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

async function getBillingAlerts(token: string): Promise<AlertState[]> {
  try {
    const res = await fetch(`${API_URL}/billing/alerts`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userId, orgId, orgSlug, getToken, sessionClaims } = await auth();

  if (!userId) redirect('/sign-in');
  if (!orgId)  redirect('/select-org');

  // ── Platform admin bypass ──────────────────────────────────────────────────
  // Users with platform_role: 'admin' in Clerk publicMetadata skip all gates.
  // Set via Clerk Dashboard → Users → Public Metadata → { "platform_role": "admin" }
  const platformRole = (sessionClaims as any)?.platform_role;
  const isPlatformAdmin = platformRole === 'admin' || platformRole === 'demo';

  await provisionBusiness(orgId, orgSlug ?? 'My Business');

  const token = await getToken();
  let business: { settings?: Record<string, unknown>; mode?: string; created_at?: string } | null = null;
  let subscription: { status: string; plan: string | null } | null = null;
  let alerts: AlertState[] = [];

  if (token) {
    [business, subscription, alerts] = await Promise.all([
      getMyBusiness(token),
      getSubscriptionStatus(token),
      getBillingAlerts(token),
    ]);

    if (!isPlatformAdmin) {
      // ── Payment gate (Phase 40.3: no free trial) ───────────────────────────
      // The app opens only after the plan is paid for. Onboarding ends at
      // Stripe Checkout, so an unpaid business goes back to onboarding.
      // Read-only and cancelled businesses can still view and export.
      const exempt = ['/billing/success', '/billing/cancel', '/admin'];
      const pathname = (await headers()).get('x-pathname') ?? '';
      const paid = subscription && subscription.status !== 'none' && subscription.status !== 'incomplete';
      if (business && !paid && !exempt.some((p) => pathname.startsWith(p))) {
        redirect('/onboarding');
      }
    }
  }

  const mode = (business?.mode ?? 'business') as BusinessMode;
  const live = subscription && subscription.status !== 'none' && subscription.status !== 'incomplete';
  const plan: Plan | null = live && isPlan(subscription?.plan) ? subscription!.plan as Plan : null;
  const pathname = (await headers()).get('x-pathname') ?? '';
  const blockedFeature = !isPlatformAdmin && !canOpenPath(plan, pathname) ? featureForPath(pathname) : null;

  return (
    <AppShell mode={mode} plan={plan} showAll={isPlatformAdmin}>
      <AlertBanner alerts={alerts} />
      {blockedFeature ? <PlanUpgradePrompt feature={blockedFeature} plan={plan} /> : children}
    </AppShell>
  );
}
