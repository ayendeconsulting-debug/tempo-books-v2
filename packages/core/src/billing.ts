/**
 * Subscription states shared by the API and the web app.
 *
 * - incomplete : signed up but checkout not paid yet. The app stays closed.
 * - active     : paid and current (or a comp/ambassador account).
 * - past_due   : a payment failed. Full access for PAST_DUE_GRACE_DAYS with a
 *                banner, then read_only.
 * - read_only  : past due too long. Everything can be viewed and exported,
 *                nothing can be changed. Data is never deleted.
 * - cancelled  : the subscription ended. Behaves like read_only.
 */
export const SUBSCRIPTION_STATUSES = ['incomplete', 'active', 'past_due', 'read_only', 'cancelled'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const PAST_DUE_GRACE_DAYS = 7;

/** Can the business change data (create, edit, delete)? */
export function canWrite(status: SubscriptionStatus | 'none' | null | undefined): boolean {
  return status === 'active' || status === 'past_due';
}

/** Is the app open at all (reads allowed)? */
export function canOpenApp(status: SubscriptionStatus | 'none' | null | undefined): boolean {
  return status === 'active' || status === 'past_due' || status === 'read_only' || status === 'cancelled';
}

/** Days left before a past_due account becomes read_only (never below 0). */
export function pastDueDaysLeft(pastDueSince: Date | string | null | undefined, now: Date = new Date()): number {
  if (!pastDueSince) return PAST_DUE_GRACE_DAYS;
  const since = typeof pastDueSince === 'string' ? new Date(pastDueSince) : pastDueSince;
  const elapsed = (now.getTime() - since.getTime()) / 86_400_000;
  return Math.max(0, Math.ceil(PAST_DUE_GRACE_DAYS - elapsed));
}
