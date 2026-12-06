import { CanActivate, ExecutionContext, ForbiddenException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Request } from 'express';
import { Feature, featureDeniedMessage, hasFeature, lowestPlanWith } from '@tempo/core';
import { Subscription } from '../entities/subscription.entity';
import { REQUIRED_FEATURE_KEY } from './requires-feature.decorator';
import { loadRequestSubscription } from './subscription-context';
import { GrowthSignals } from '../growth/growth-bus';

/**
 * PlanGuard (global): enforces @RequiresFeature against the business plan
 * using the single entitlements map in @tempo/core. A business needs a paid
 * plan (any status other than incomplete) for any feature-tagged route.
 * Downgraded businesses keep their data; the routes just answer 403.
 */
@Injectable()
export class PlanGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectRepository(Subscription)
    private readonly subscriptionRepo: Repository<Subscription>,
    private readonly signals: GrowthSignals,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<Feature | undefined>(REQUIRED_FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!feature) return true;

    const req = context.switchToHttp().getRequest<Request>();
    // Phase 40.7: platform admins get exactly what the business's plan allows.
    if (!req.user?.businessId) return true;

    const sub = await loadRequestSubscription(req, this.subscriptionRepo);
    const plan = sub && sub.status !== 'incomplete' ? sub.plan : null;
    if (hasFeature(plan, feature)) return true;
    if (sub && plan) this.signals.planLimit(sub.business_id, sub.customer_email, plan, feature);

    throw new ForbiddenException({
      statusCode: HttpStatus.FORBIDDEN,
      error: 'PlanFeatureRequired',
      feature,
      plan,
      upgrade_to: lowestPlanWith(feature),
      message: plan ? featureDeniedMessage(plan, feature) : 'Choose a plan to use this part of Tempo Books.',
    });
  }
}
