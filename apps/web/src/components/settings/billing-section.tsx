'use client';

import { useState, useTransition } from 'react';
import { AlertTriangle, CreditCard, ExternalLink, Loader2 } from 'lucide-react';
import { PLANS, PLAN_LABEL, PLAN_PRICE_CAD, PLAN_RANK, type BillingCycle, type Plan } from '@tempo/core';
import type { SubscriptionView } from '@/lib/subscription-types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AdminOnly } from '@/components/admin-only';
import { toastError, toastSuccess } from '@/lib/toast';
import { cn } from '@/lib/utils';
import {
  cancelScheduledChange, cancelSubscription, changePlan, createPortalSession, resumeSubscription,
} from '@/app/(app)/settings/actions';

const STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-success-light text-success border-success/20' },
  past_due: { label: 'Payment failed', cls: 'bg-warning-light text-warning border-warning/20' },
  read_only: { label: 'Read only', cls: 'bg-danger-light text-danger border-danger/20' },
  cancelled: { label: 'Ended', cls: 'bg-danger-light text-danger border-danger/20' },
  incomplete: { label: 'Not paid yet', cls: 'bg-muted text-muted-foreground border-border' },
  none: { label: 'No plan', cls: 'bg-muted text-muted-foreground border-border' },
};

function fmtDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '–';
}

function fmtCad(cents: number): string {
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}

export function BillingSection({ subscription }: { subscription: SubscriptionView | null }) {
  const sub = subscription;
  const status = sub?.status ?? 'none';
  const badge = STATUS[status] ?? STATUS.none;
  const [pending, start] = useTransition();
  const [picking, setPicking] = useState(false);
  const [cycle, setCycle] = useState<BillingCycle>(sub?.billing_cycle ?? 'monthly');
  const [error, setError] = useState<string | null>(null);

  const paysThroughStripe = sub?.has_stripe_customer && !sub?.is_comp;

  function run(fn: () => Promise<{ success: boolean; error?: string; data?: any }>, done?: string) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.success) {
        setError(r.error ?? 'Something went wrong.');
        toastError('Billing', r.error ?? 'Something went wrong.');
        return;
      }
      if (r.data?.url) {
        window.location.href = r.data.url;
        return;
      }
      if (done) toastSuccess('Billing', done);
    });
  }

  function openPortal() {
    setError(null);
    start(async () => {
      const r = await createPortalSession();
      if (r.success && r.url) window.location.href = r.url;
      else setError(r.error ?? 'Could not open the billing portal.');
    });
  }

  function choose(plan: Plan) {
    const current = sub?.plan;
    const live = status === 'active' || status === 'past_due';
    const note = live && current
      ? PLAN_RANK[plan] > PLAN_RANK[current] || (plan === current && cycle === 'annual')
        ? `Switched to ${PLAN_LABEL[plan]}. The difference is charged now.`
        : `${PLAN_LABEL[plan]} starts on ${fmtDate(sub?.current_period_end ?? null)}. You keep everything until then.`
      : undefined;
    run(() => changePlan(plan, cycle), note);
    setPicking(false);
  }

  return (
    <Card id="billing">
      <CardHeader className="flex-row items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <CardTitle>Plan and billing</CardTitle>
        </div>
        <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium', badge.cls)}>{badge.label}</span>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg bg-muted px-4 py-3">
            <dt className="mb-1 text-xs text-muted-foreground">Plan</dt>
            <dd className="text-sm font-medium text-foreground">
              {sub?.plan ? `${PLAN_LABEL[sub.plan]}, ${sub.billing_cycle === 'annual' ? 'yearly' : 'monthly'}` : 'None'}
              {sub?.is_comp && <span className="ml-2 text-xs font-normal text-muted-foreground">Complimentary</span>}
            </dd>
          </div>
          <div className="rounded-lg bg-muted px-4 py-3">
            <dt className="mb-1 text-xs text-muted-foreground">Next charge</dt>
            <dd className="text-sm font-medium text-foreground">
              {sub?.next_charge_cents != null ? `${fmtCad(sub.next_charge_cents)} on ${fmtDate(sub.next_charge_at)}` : sub?.cancel_at_period_end ? 'None, plan ends' : '–'}
            </dd>
          </div>
        </dl>

        {sub?.scheduled_plan && (
          <div className="flex flex-col gap-2 rounded-lg border border-border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-foreground">
              Changing to {PLAN_LABEL[sub.scheduled_plan]} ({sub.scheduled_billing_cycle === 'annual' ? 'yearly' : 'monthly'}) on {fmtDate(sub.scheduled_change_at)}.
            </p>
            <AdminOnly>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(cancelScheduledChange, 'Your current plan stays as it is.')}>Keep current plan</Button>
            </AdminOnly>
          </div>
        )}

        {sub?.cancel_at_period_end && (
          <div className="flex flex-col gap-2 rounded-lg border border-warning/20 bg-warning-light px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-warning">Your plan ends on {fmtDate(sub.current_period_end)}. After that your books are read only. Nothing is deleted.</p>
            <AdminOnly>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(resumeSubscription, 'Your plan will renew as normal.')}>Keep my plan</Button>
            </AdminOnly>
          </div>
        )}

        {status === 'past_due' && (
          <p className="flex items-start gap-2 rounded-lg border border-warning/20 bg-warning-light px-4 py-3 text-sm text-warning">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
            Your last payment failed. Update your card within {sub?.past_due_days_left ?? 7} day{sub?.past_due_days_left === 1 ? '' : 's'} or your books become read only.
          </p>
        )}
        {(status === 'read_only' || status === 'cancelled') && (
          <p className="rounded-lg border border-danger/20 bg-danger-light px-4 py-3 text-sm text-danger">
            Your books are read only. You can still view and export everything. Choose a plan to make changes again.
          </p>
        )}

        <AdminOnly>
          {picking && (
            <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
              <div role="radiogroup" aria-label="Billing period" className="inline-flex self-start rounded-lg border border-border bg-card p-1">
                {(['monthly', 'annual'] as const).map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={cycle === c} onClick={() => setCycle(c)}
                    className={cn('min-h-10 rounded-md px-4 text-sm font-medium', cycle === c ? 'bg-primary text-primary-foreground' : 'text-text-secondary hover:text-foreground')}>
                    {c === 'monthly' ? 'Monthly' : 'Yearly (2 months free)'}
                  </button>
                ))}
              </div>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {PLANS.map((p) => {
                  const current = sub?.plan === p && sub?.billing_cycle === cycle && (status === 'active' || status === 'past_due');
                  return (
                    <li key={p}>
                      <button type="button" disabled={pending || current} onClick={() => choose(p)}
                        className={cn('flex min-h-16 w-full flex-col items-start rounded-lg border px-4 py-3 text-left transition-colors disabled:opacity-60',
                          current ? 'border-primary bg-primary-light' : 'border-border hover:border-primary')}>
                        <span className="text-sm font-semibold text-foreground">{PLAN_LABEL[p]}{current && ' (current)'}</span>
                        <span className="text-xs text-muted-foreground">${PLAN_PRICE_CAD[p][cycle]} CAD {cycle === 'monthly' ? 'a month' : 'a year'}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-muted-foreground">Upgrades start now and you pay the difference. Downgrades start at your next billing date. Your data is always kept.</p>
            </div>
          )}

          {error && <p role="alert" className="text-sm text-danger">{error}</p>}

          <div className="flex flex-wrap justify-end gap-2">
            {pending && <Loader2 className="h-5 w-5 animate-spin self-center text-muted-foreground" aria-label="Working" />}
            {!sub?.is_comp && (
              <Button variant={picking ? 'outline' : 'default'} disabled={pending} onClick={() => setPicking((v) => !v)}>
                {picking ? 'Close' : sub?.plan && status !== 'incomplete' && status !== 'none' ? 'Change plan' : 'Choose a plan'}
              </Button>
            )}
            {paysThroughStripe && (
              <Button variant="outline" disabled={pending} onClick={openPortal} className="gap-2">
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Payment method and invoices
              </Button>
            )}
            {paysThroughStripe && (status === 'active' || status === 'past_due') && !sub?.cancel_at_period_end && (
              <Button variant="ghost" disabled={pending}
                onClick={() => { if (window.confirm('Cancel your plan? It stays active until the end of the period, then your books become read only. Nothing is deleted.')) run(cancelSubscription, 'Your plan will end at the end of the period.'); }}>
                Cancel plan
              </Button>
            )}
          </div>
        </AdminOnly>
      </CardContent>
    </Card>
  );
}
