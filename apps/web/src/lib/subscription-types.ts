/**
 * Subscription types for the web app. Plans, features and statuses come
 * from @tempo/core, the same module the API uses, so both stay in step.
 * 'none' is a UI-only state for a business with no subscription row.
 */
import type { BillingCycle, Plan, SubscriptionStatus } from '@tempo/core';

export type SubscriptionStatusUI = SubscriptionStatus | 'none';
export type SubscriptionPlanUI = Plan;
export type BillingCycleUI = BillingCycle;

/** GET /billing/subscription */
export interface SubscriptionView {
  status: SubscriptionStatusUI;
  plan: Plan | null;
  billing_cycle: BillingCycle | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  scheduled_plan: Plan | null;
  scheduled_billing_cycle: BillingCycle | null;
  scheduled_change_at: string | null;
  past_due_since: string | null;
  past_due_days_left: number | null;
  read_only_since: string | null;
  is_comp: boolean;
  has_stripe_customer: boolean;
  next_charge_cents: number | null;
  next_charge_at: string | null;
}

/** The plan whose features the business can use right now (null before checkout). */
export function livePlan(sub: Pick<SubscriptionView, 'status' | 'plan'> | null | undefined): Plan | null {
  if (!sub || sub.status === 'none' || sub.status === 'incomplete') return null;
  return sub.plan;
}
