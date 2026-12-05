'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@clerk/nextjs';
import { Check, Loader2 } from 'lucide-react';
import { createCheckoutSession } from '@/app/(marketing)/pricing/checkout-actions';
import { cn } from '@/lib/utils';
import { PLANS, formatCad, signUpHref, type PlanKey } from './content';

type Billing = 'monthly' | 'annual';

/** Three plan cards. With `toggle`, shows a Monthly / Annual switch above them. */
export function PlanCards({ toggle = false, headingLevel = 'h3' }: { toggle?: boolean; headingLevel?: 'h2' | 'h3' }) {
  const [billing, setBilling] = useState<Billing>('monthly');
  const [busy, setBusy] = useState<PlanKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { isSignedIn } = useAuth();
  const Heading = headingLevel;

  // Signed-in users go straight to Stripe checkout. Plan keys are the v2
  // ones; the API accepts them once plan logic lands (40.3).
  async function checkout(plan: PlanKey) {
    setError(null);
    setBusy(plan);
    const res = await createCheckoutSession(plan, billing);
    if (res.url) {
      window.location.href = res.url;
      return;
    }
    setBusy(null);
    setError('Checkout for this plan is not open yet. Email hello@gettempo.ca and we will set you up.');
  }

  return (
    <div>
      {toggle && (
        <div className="mb-8 flex justify-center">
          <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-lg border border-border bg-card p-1">
            {(['monthly', 'annual'] as const).map((b) => (
              <button
                key={b}
                type="button"
                role="radio"
                aria-checked={billing === b}
                onClick={() => setBilling(b)}
                className={cn(
                  'inline-flex min-h-11 items-center gap-2 rounded-md px-4 text-sm font-medium transition-colors',
                  billing === b ? 'bg-primary text-primary-foreground' : 'text-text-secondary hover:text-foreground',
                )}
              >
                {b === 'monthly' ? 'Monthly' : 'Annual'}
                {b === 'annual' && (
                  <span className={cn('rounded-full px-2 py-0.5 text-xs', billing === b ? 'bg-primary-foreground/20' : 'bg-primary-light text-primary-hover')}>
                    2 months free
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {PLANS.map((p) => {
          const price = billing === 'monthly' ? p.monthly : p.annual;
          return (
            <article
              key={p.key}
              className={cn(
                'flex flex-col gap-4 rounded-xl border bg-card p-6 sm:p-7',
                p.featured ? 'border-primary ring-1 ring-primary' : 'border-border',
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <Heading className="text-xl font-semibold text-foreground">{p.name}</Heading>
                <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', p.featured ? 'bg-primary-light text-primary-hover' : 'bg-muted text-text-secondary')}>
                  {p.badge}
                </span>
              </div>
              <p className="text-[15px] text-text-secondary">{p.who}</p>
              <div>
                <p>
                  <span className="text-[36px] font-bold tracking-[-0.02em] tabular-nums text-foreground">{formatCad(price)}</span>
                  <span className="text-sm text-muted-foreground"> CAD {billing === 'monthly' ? 'a month' : 'a year'}</span>
                </p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  {billing === 'monthly' ? `or ${formatCad(p.annual)} a year` : `${formatCad(p.monthly)} a month if billed monthly`}
                </p>
              </div>
              <ul className="flex flex-1 flex-col gap-2.5 text-sm text-foreground">
                {p.items.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check className="mt-0.5 h-[18px] w-[18px] flex-none text-primary" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={() => checkout(p.key)}
                  disabled={busy !== null}
                  className={cn(ctaClass(p.featured), 'disabled:opacity-60')}
                >
                  {busy === p.key && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  Choose {p.name}
                </button>
              ) : (
                <Link href={signUpHref(p.key)} prefetch={false} className={ctaClass(p.featured)}>
                  Choose {p.name}
                </Link>
              )}
            </article>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-6 rounded-lg border border-warning/20 bg-warning-light px-4 py-3 text-sm text-warning">
          {error}
        </p>
      )}
    </div>
  );
}

function ctaClass(featured?: boolean) {
  return cn(
    'inline-flex min-h-12 items-center justify-center rounded-md border text-[15px] font-medium transition-colors',
    featured
      ? 'border-primary bg-primary text-primary-foreground hover:bg-primary-hover'
      : 'border-control-border bg-card text-foreground hover:bg-accent',
  );
}
