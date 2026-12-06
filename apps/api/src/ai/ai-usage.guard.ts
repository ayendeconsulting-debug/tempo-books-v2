import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Request } from 'express';
import { AiUsageLog, AiFeature } from '../entities/ai-usage-log.entity';
import { Subscription } from '../entities/subscription.entity';
import { AiUsageService } from './services/ai-usage.service';
import { AI_FEATURE_KEY } from './decorators/ai-feature.decorator';

/** Monthly AI call caps per subscription plan */
const PLAN_CAPS: Record<string, number> = {
  starter:    100,  // Phase 34g: raised from 50
  pro:        1000, // Phase 34g: raised from 200
  accountant: 2000, // Phase 34g: raised from 500
  trialing:   1000, // Phase 34g: raised from 200 // grace cap during trial – matches Pro
};

@Injectable()
export class AiUsageGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly aiUsageService: AiUsageService,
    @InjectRepository(AiUsageLog)
    private readonly usageRepo: Repository<AiUsageLog>,
    @InjectRepository(Subscription)
    private readonly subscriptionRepo: Repository<Subscription>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<AiFeature>(AI_FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // If no @AiFeatureType decorator present, allow the request through
    if (!feature) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const businessId = req.user!.businessId;

    // ── Determine plan ────────────────────────────────────────────────────────
    const subscription = await this.subscriptionRepo.findOne({
      where: { business_id: businessId },
    });

    let capKey = 'starter';
    if (subscription) {
      capKey = subscription.status === 'trialing' ? 'trialing' : subscription.plan;
    }
    const cap = PLAN_CAPS[capKey] ?? PLAN_CAPS.starter;
    const monthStart = this.aiUsageService.getCurrentMonthStart();

    // ── Per-business cap ────────────────────────────────────
    const used = await this.aiUsageService.getBusinessUsage(businessId, monthStart);

    if (used >= cap) {
      throw new HttpException(
        {
          error: 'AI usage limit reached for your plan. Please upgrade to continue.',
          feature,
          used,
          cap,
          scope: 'business',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
