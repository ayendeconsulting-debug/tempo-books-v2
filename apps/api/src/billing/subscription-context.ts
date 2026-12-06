import type { Request } from 'express';
import type { Repository } from 'typeorm';
import type { Subscription } from '../entities/subscription.entity';

const KEY = '__tempoSubscription';

/**
 * Load the business subscription once per request and share it between the
 * global guards (BillingGuard, PlanGuard) and the AI usage guard.
 * Returns null when the business has no subscription row.
 */
export async function loadRequestSubscription(
  req: Request,
  repo: Repository<Subscription>,
): Promise<Subscription | null> {
  const cached = (req as any)[KEY] as Subscription | null | undefined;
  if (cached !== undefined) return cached;
  const businessId = req.user?.businessId;
  const sub = businessId ? await repo.findOne({ where: { business_id: businessId } }) : null;
  (req as any)[KEY] = sub;
  return sub;
}

export function isPlatformAdmin(req: Request): boolean {
  return req.user?.platform_role === 'admin';
}
