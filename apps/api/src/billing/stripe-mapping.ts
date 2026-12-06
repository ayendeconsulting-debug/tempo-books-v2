import type Stripe from 'stripe';
import { BillingCycle, Plan, PLANS, PLAN_RANK, SubscriptionStatus } from '@tempo/core';

/**
 * Pure helpers that translate between Stripe objects and Tempo's billing
 * model. Kept free of Nest and the database so they can be unit tested.
 */

type Env = Record<string, string | undefined>;

const CYCLES: BillingCycle[] = ['monthly', 'annual'];

/** Env var holding the Stripe price for a plan and cycle, e.g. STRIPE_PRO_ANNUAL_PRICE_ID. */
export function priceEnvName(plan: Plan, cycle: BillingCycle): string {
  return `STRIPE_${plan.toUpperCase()}_${cycle.toUpperCase()}_PRICE_ID`;
}

export function priceIdFor(plan: Plan, cycle: BillingCycle, env: Env = process.env): string | null {
  return env[priceEnvName(plan, cycle)] || null;
}

/** Which plan and cycle a Stripe price belongs to, or null if it is not one of ours. */
export function planFromPriceId(
  priceId: string | null | undefined,
  env: Env = process.env,
): { plan: Plan; cycle: BillingCycle } | null {
  if (!priceId) return null;
  for (const plan of PLANS) {
    for (const cycle of CYCLES) {
      if (env[priceEnvName(plan, cycle)] === priceId) return { plan, cycle };
    }
  }
  return null;
}

/** The Tempo price item on a Stripe subscription (first item that maps to a plan). */
export function planFromSubscription(
  sub: Pick<Stripe.Subscription, 'items' | 'metadata'>,
  env: Env = process.env,
): { plan: Plan; cycle: BillingCycle; priceId: string | null; itemId: string | null } | null {
  for (const item of sub.items?.data ?? []) {
    const hit = planFromPriceId(item.price?.id, env);
    if (hit) return { ...hit, priceId: item.price.id, itemId: item.id };
  }
  return null;
}

/**
 * Map a Stripe subscription status to ours.
 *
 * A business that is already read_only stays read_only while Stripe still
 * says past_due/unpaid; only a successful payment (active) reopens it.
 */
export function mapStripeStatus(
  stripeStatus: Stripe.Subscription.Status,
  current?: SubscriptionStatus | null,
): SubscriptionStatus {
  switch (stripeStatus) {
    case 'active':
    case 'trialing':
      return 'active';
    case 'past_due':
    case 'unpaid':
      return current === 'read_only' ? 'read_only' : 'past_due';
    case 'incomplete':
      return 'incomplete';
    case 'paused':
      return 'read_only';
    case 'canceled':
    case 'incomplete_expired':
      return 'cancelled';
    default:
      return current ?? 'incomplete';
  }
}

export type PlanChangeKind = 'none' | 'immediate' | 'period_end';

/**
 * Upgrades (higher plan, or monthly to annual on the same plan) apply now
 * with proration. Downgrades (lower plan, or annual to monthly) wait for the
 * end of the paid period so the customer keeps what they paid for.
 */
export function classifyPlanChange(
  from: { plan: Plan; cycle: BillingCycle },
  to: { plan: Plan; cycle: BillingCycle },
): PlanChangeKind {
  if (from.plan === to.plan && from.cycle === to.cycle) return 'none';
  if (PLAN_RANK[to.plan] > PLAN_RANK[from.plan]) return 'immediate';
  if (PLAN_RANK[to.plan] < PLAN_RANK[from.plan]) return 'period_end';
  return to.cycle === 'annual' ? 'immediate' : 'period_end';
}

/** Normalised monthly revenue in cents (annual prices divided by 12). */
export function monthlyAmountCents(price: Pick<Stripe.Price, 'unit_amount' | 'recurring'> | null | undefined): number {
  if (!price) return 0;
  const amount = price.unit_amount ?? 0;
  return price.recurring?.interval === 'year' ? Math.round(amount / 12) : amount;
}

/** Stripe timestamp (seconds) to Date. */
export function fromUnix(seconds: number | null | undefined): Date | null {
  return seconds ? new Date(seconds * 1000) : null;
}

/** current_period_end moved onto subscription items in newer Stripe API versions. */
export function periodEnd(sub: Stripe.Subscription): Date | null {
  const top = (sub as unknown as { current_period_end?: number }).current_period_end;
  const item = (sub.items?.data?.[0] as unknown as { current_period_end?: number } | undefined)?.current_period_end;
  return fromUnix(top ?? item ?? null);
}

/** The Stripe id behind a string-or-object reference. */
export function refId(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  return typeof ref === 'string' ? ref : ref.id;
}
