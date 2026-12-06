import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  HttpCode,
  HttpStatus,
  Headers,
  RawBodyRequest,
} from '@nestjs/common';
import { Request } from 'express';
import { BillingService } from './billing.service';
import { BillingAlertService } from './billing-alert.service';
import { ChangePlanDto, ConfirmCheckoutDto, CreateCheckoutSessionDto, CreatePortalSessionDto } from './dto/billing.dto';
import { Roles } from '../auth/roles.decorator';
import { Public } from '../auth/public.decorator';

@Controller('billing')
export class BillingController {
  constructor(
    private readonly billingService: BillingService,
    private readonly billingAlertService: BillingAlertService,
  ) {}

  /**
   * POST /billing/create-checkout-session
   * Start Stripe Checkout for a plan (owner only). No trial.
   */
  @Roles('admin')
  @Post('create-checkout-session')
  @HttpCode(HttpStatus.OK)
  async createCheckoutSession(
    @Req() req: Request,
    @Body() dto: CreateCheckoutSessionDto,
  ) {
    return this.billingService.createCheckoutSession(
      req.user!.businessId,
      req.user!.userId,
      dto,
    );
  }

  /**
   * POST /billing/create-portal-session
   * Stripe Customer Portal (payment method, invoices).
   */
  @Roles('admin')
  @Post('create-portal-session')
  @HttpCode(HttpStatus.OK)
  async createPortalSession(
    @Req() req: Request,
    @Body() dto: CreatePortalSessionDto,
  ) {
    return this.billingService.createPortalSession(
      req.user!.businessId,
      dto.return_url,
    );
  }

  /**
   * GET /billing/subscription
   * Return current subscription status for the authenticated business.
   */
  @Get('subscription')
  async getSubscription(@Req() req: Request) {
    return this.billingService.getSubscription(req.user!.businessId);
  }

  /**
   * POST /billing/confirm-checkout - called by /billing/success so the app
   * opens straight after payment even if the Stripe webhook is still on its way.
   */
  @Post('confirm-checkout')
  @HttpCode(HttpStatus.OK)
  async confirmCheckout(@Req() req: Request, @Body() dto: ConfirmCheckoutDto) {
    return this.billingService.confirmCheckout(req.user!.businessId, dto.session_id);
  }

  /** POST /billing/change-plan - upgrade now (prorated) or downgrade at period end. */
  @Roles('admin')
  @Post('change-plan')
  @HttpCode(HttpStatus.OK)
  async changePlan(@Req() req: Request, @Body() dto: ChangePlanDto) {
    return this.billingService.changePlan(req.user!.businessId, dto.plan, dto.billing_cycle);
  }

  /** POST /billing/cancel-scheduled-change - keep the current plan. */
  @Roles('admin')
  @Post('cancel-scheduled-change')
  @HttpCode(HttpStatus.OK)
  async cancelScheduledChange(@Req() req: Request) {
    return this.billingService.cancelScheduledChange(req.user!.businessId);
  }

  /** POST /billing/cancel - cancel at period end; data is kept. */
  @Roles('admin')
  @Post('cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(@Req() req: Request) {
    return this.billingService.cancelSubscription(req.user!.businessId);
  }

  /** POST /billing/resume - undo a pending cancellation. */
  @Roles('admin')
  @Post('resume')
  @HttpCode(HttpStatus.OK)
  async resume(@Req() req: Request) {
    return this.billingService.resumeSubscription(req.user!.businessId);
  }

  /**
   * GET /billing/alerts
   * Return active billing alerts for the authenticated business.
   * Used by AlertBanner to render contextual in-app notifications.
   */
  @Get('alerts')
  async getAlerts(@Req() req: Request) {
    return this.billingAlertService.computeAlerts(req.user!.businessId);
  }

  /**
   * POST /billing/webhook
   * Stripe webhook endpoint — bypasses JWT auth via @Public().
   */
  @Public()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    const rawBody = req.rawBody;
    if (!rawBody) {
      throw new Error('Raw body not available — ensure rawBody: true in NestFactory.create');
    }
    await this.billingService.handleWebhook(rawBody, signature);
    return { received: true };
  }
}

