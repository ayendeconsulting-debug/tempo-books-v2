import Link from 'next/link';
import { Lock } from 'lucide-react';
import { FEATURE_LABEL, PLAN_LABEL, lowestPlanWith, type Feature, type Plan } from '@tempo/core';

/** Shown in place of a page the business's plan doesn't include. Data is kept. */
export function PlanUpgradePrompt({ feature, plan }: { feature: Feature; plan: Plan | null }) {
  const target = lowestPlanWith(feature);
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center sm:p-8">
        <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary-light text-primary">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </span>
        <h1 className="text-xl font-semibold text-foreground">{FEATURE_LABEL[feature]} isn&apos;t on your plan</h1>
        <p className="mt-2 text-[15px] text-text-secondary">
          {plan ? `You're on ${PLAN_LABEL[plan]}.` : ''} {target ? `${FEATURE_LABEL[feature]} is included on ${PLAN_LABEL[target]}${target !== 'business' ? ' and up' : ''}.` : ''} Anything you saved before is kept.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Link href="/settings#billing" className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary-hover">
            Change plan
          </Link>
          <Link href="/dashboard" className="inline-flex min-h-11 items-center justify-center rounded-md border border-border px-5 text-sm font-medium text-foreground hover:bg-accent">
            Back to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
