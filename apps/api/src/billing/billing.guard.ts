import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Request } from 'express';
import { canWrite } from '@tempo/core';
import { Subscription } from '../entities/subscription.entity';
import { loadRequestSubscription } from './subscription-context';

/**
 * BillingGuard (global, registered in AppModule after JwtAuthGuard).
 *
 * read_only and cancelled businesses can read and export but not change
 * anything: POST/PUT/PATCH/DELETE get a 403 with a clear message. Data is
 * never deleted. Businesses without a paid plan yet (incomplete / none) pass
 * here so onboarding can save its answers; paid features are gated by
 * PlanGuard and the web app keeps the app closed until payment.
 *
 * Always allowed: /billing (to pay), /auth, /admin, /health, /webhooks, /legal,
 * /onboarding (checklist and tip switches only; it never touches the books).
 */
@Injectable()
export class BillingGuard implements CanActivate {
  private readonly logger = new Logger(BillingGuard.name);
  private readonly exemptPrefixes = ['/billing', '/auth', '/admin', '/health', '/webhooks', '/legal', '/onboarding'];

  constructor(
    @InjectRepository(Subscription)
    private readonly subscriptionRepo: Repository<Subscription>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const path = req.path ?? req.url ?? '';
    if (this.exemptPrefixes.some((p) => path === p || path.startsWith(p + '/'))) return true;
    // Phase 40.7: platform admins get exactly what the business's plan allows.
    if (!req.user?.businessId) return true;

    const method = (req.method ?? 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

    const sub = await loadRequestSubscription(req, this.subscriptionRepo);
    if (!sub || sub.status === 'incomplete' || canWrite(sub.status)) return true;

    this.logger.warn(`Read-only write blocked: business=${req.user.businessId} ${method} ${path}`);
    throw new ForbiddenException({
      statusCode: HttpStatus.FORBIDDEN,
      error: 'ReadOnly',
      message:
        sub.status === 'cancelled'
          ? 'Your subscription has ended, so your books are read only. Choose a plan to make changes again.'
          : 'Your account is read only because a payment failed. Update your payment details to make changes again.',
      reactivate_url: '/settings',
    });
  }
}
