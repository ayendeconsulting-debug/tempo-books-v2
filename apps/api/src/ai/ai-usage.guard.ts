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
import { aiCallCap } from '../billing/ai-cap';
import { GrowthSignals } from '../growth/growth-bus';


@Injectable()
export class AiUsageGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly aiUsageService: AiUsageService,
    @InjectRepository(AiUsageLog)
    private readonly usageRepo: Repository<AiUsageLog>,
    @InjectRepository(Subscription)
    private readonly subscriptionRepo: Repository<Subscription>,
    private readonly signals: GrowthSignals,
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

    const cap = aiCallCap(subscription);
    const monthStart = this.aiUsageService.getCurrentMonthStart();

    // ── Per-business cap ────────────────────────────────────
    const used = await this.aiUsageService.getBusinessUsage(businessId, monthStart);
    // Phase 40.9: AI allowance signals (80% warning, 100% reached) for the notice emails.
    this.signals.aiUsage(businessId, subscription?.customer_email, subscription?.plan, used, cap);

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
