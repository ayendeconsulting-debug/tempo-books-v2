import Link from 'next/link';
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { PLAN_LABEL, isPlan } from '@tempo/core';
import { api } from '@/lib/api';
import type { SubscriptionView } from '@/lib/subscription-types';

/**
 * Stripe Checkout lands here. We confirm the session with the API straight
 * away (the webhook may still be on its way) so the app opens at once.
 * First-time buyers coming from onboarding go on to connect a bank.
 */
export default async function BillingSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { session_id } = await searchParams;
  const cookieStore = await cookies();
  const fromOnboarding = !!cookieStore.get('onboarding_checkout');

  let sub: SubscriptionView | null = null;
  try {
    sub = session_id
      ? await api<SubscriptionView>('/billing/confirm-checkout', { method: 'POST', body: JSON.stringify({ session_id }) })
      : await api<SubscriptionView>('/billing/subscription', { method: 'GET' });
  } catch {
    sub = null;
  }

  const paid = !!sub && sub.status !== 'none' && sub.status !== 'incomplete';
  if (paid && fromOnboarding) redirect('/banks');

  const planLabel = sub?.plan && isPlan(sub.plan) ? PLAN_LABEL[sub.plan] : null;

  return (
    <div className="flex min-h-[80vh] items-center justify-center px-4 py-16 sm:px-6">
      <div className="w-full max-w-lg text-center">
        {paid ? (
          <>
            <div className="mb-6 inline-flex h-16 w-16 items-center justify-center rounded-full bg-primary-light">
              <CheckCircle2 className="h-8 w-8 text-primary" aria-hidden="true" />
            </div>
            <h1 className="mb-3 text-3xl font-bold text-foreground">You&apos;re all set</h1>
            <p className="mb-8 leading-relaxed text-muted-foreground">
              Thanks for your payment.
              {planLabel && <> You&apos;re on the <strong className="text-foreground">{planLabel}</strong> plan.</>}
            </p>
            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <Link href="/banks" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-primary px-6 text-[15px] font-medium text-primary-foreground hover:bg-primary-hover">
                Connect your bank <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/dashboard" className="inline-flex min-h-12 items-center justify-center rounded-md border border-border px-6 text-[15px] font-medium text-foreground hover:bg-accent">
                Go to your dashboard
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="mb-6 inline-flex h-16 w-16 items-center justify-center rounded-full bg-muted">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
            </div>
            <h1 className="mb-3 text-3xl font-bold text-foreground">Confirming your payment</h1>
            <p className="mb-8 leading-relaxed text-muted-foreground">
              This usually takes a few seconds. Refresh the page if it doesn&apos;t move on.
            </p>
            <Link href={session_id ? `/billing/success?session_id=${encodeURIComponent(session_id)}` : '/billing/success'}
              className="inline-flex min-h-12 items-center justify-center rounded-md bg-primary px-6 text-[15px] font-medium text-primary-foreground hover:bg-primary-hover">
              Check again
            </Link>
          </>
        )}
        <p className="mt-6 text-xs text-muted-foreground">
          Questions? <a href="mailto:hello@gettempo.ca" className="text-primary underline-offset-2 hover:underline">hello@gettempo.ca</a>
        </p>
      </div>
    </div>
  );
}
