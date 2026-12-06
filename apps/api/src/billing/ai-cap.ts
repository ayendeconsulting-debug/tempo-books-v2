import { PLAN_LIMITS } from '@tempo/core';
import type { Subscription } from '../entities/subscription.entity';

/**
 * Monthly AI call cap for a business, from @tempo/core PLAN_LIMITS
 * (Basic 100, Pro 1,000, Business 3,000). No paid plan yet = 0.
 */
export function aiCallCap(sub: Pick<Subscription, 'plan' | 'status'> | null | undefined): number {
  if (!sub || sub.status === 'incomplete') return 0;
  return PLAN_LIMITS[sub.plan]?.aiCallsPerMonth ?? 0;
}
