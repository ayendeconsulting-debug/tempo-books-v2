import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';

const API_URL = process.env.API_URL || 'http://localhost:3005';

/** A business that has already paid has nothing left to set up here. */
export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const { userId, orgId, getToken } = await auth();
  if (!userId) redirect('/sign-in');
  if (!orgId) redirect('/select-org');
  const token = await getToken();
  if (token) {
    const res = await fetch(`${API_URL}/billing/subscription`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    }).catch(() => null);
    const sub = res?.ok ? await res.json().catch(() => null) : null;
    if (sub && sub.status !== 'none' && sub.status !== 'incomplete') redirect('/dashboard');
  }
  return children;
}
