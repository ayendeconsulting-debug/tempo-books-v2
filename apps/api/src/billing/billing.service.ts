import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Stripe from 'stripe';
import {
  BillingCycle,
  Plan,
  PLAN_LABEL,
  PLAN_PRICE_CAD,
  pastDueDaysLeft,
} from '@tempo/core';
import { Subscription, SubscriptionStatus } from '../entities/subscription.entity';
import { CreateCheckoutSessionDto } from './dto/billing.dto';
import { EmailService } from '../email/email.service';
import { ReferralsService } from '../referrals/referrals.service';
import { BusinessesService } from '../businesses/businesses.service';
import {
  classifyPlanChange,
  fromUnix,
  mapStripeStatus,
  monthlyAmountCents,
  periodEnd,
  planFromSubscription,
  priceIdFor,
  refId,
} from './stripe-mapping';
import { GrowthBus } from '../growth/growth-bus';

function formatAmount(cents: number | null, currency: string): string {
  if (cents === null) return 'your plan rate';
  return '$' + (cents / 100).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (currency || 'cad').toUpperCase();
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

export interface SubscriptionView {
  status: SubscriptionStatus | 'none';
  plan: Plan | null;
  billing_cycle: BillingCycle | null;
  current_period_end: Date | null;
  cancel_at_period_end: boolean;
  scheduled_plan: Plan | null;
  scheduled_billing_cycle: BillingCycle | null;
  scheduled_change_at: Date | null;
  past_due_since: Date | null;
  past_due_days_left: number | null;
  read_only_since: Date | null;
  is_comp: boolean;
  has_stripe_customer: boolean;
  next_charge_cents: number | null;
  next_charge_at: Date | null;
}

/**
 * Phase 40.3 billing.
 *
 * - No free trial: onboarding ends at Stripe Checkout and the app opens
 *   after payment (checkout.session.completed / customer.subscription.*).
 * - Plan decides business mode (Basic personal, Pro freelancer, Business
 *   business).
 * - Upgrades apply at once with proration; downgrades are booked for the end
 *   of the period with a Stripe subscription schedule. Data is always kept.
 * - Failed payment: past_due with a banner for 7 days, then read_only (see
 *   BillingStateProcessor). Cancelled subscriptions also become read only.
 * - Comp / ambassador accounts: active with no Stripe subscription.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private readonly stripe: Stripe;

  constructor(
    @InjectRepository(Subscription)
    private readonly subscriptionRepo: Repository<Subscription>,
    private readonly emailService: EmailService,
    private readonly referralsService: ReferralsService,
    private readonly businessesService: BusinessesService,
    private readonly bus: GrowthBus,
  ) {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) {
      this.logger.warn('STRIPE_SECRET_KEY not set - billing features disabled');
    }
    this.stripe = new Stripe(secretKey ?? 'sk_test_placeholder', {
      apiVersion: '2023-10-16',
    });
  }

  /** Test hook: swap in a fake Stripe client. */
  setStripeClient(client: Stripe): void {
    (this as unknown as { stripe: Stripe }).stripe = client;
  }

  private frontendUrl(): string {
    return process.env.FRONTEND_URL?.split(',')[0]?.trim() || 'https://gettempo.ca';
  }

  private requirePrice(plan: Plan, cycle: BillingCycle): string {
    const priceId = priceIdFor(plan, cycle);
    if (!priceId) {
      throw new InternalServerErrorException(`Checkout for ${PLAN_LABEL[plan]} (${cycle}) is not set up yet.`);
    }
    return priceId;
  }

  // ==========================================================================
  // Checkout and plan management
  // ==========================================================================

  /**
   * Start Stripe Checkout for a plan. A business that already pays is sent
   * through changePlan instead, so it never ends up with two subscriptions.
   */
  async createCheckoutSession(
    businessId: string,
    userId: string,
    dto: CreateCheckoutSessionDto,
  ): Promise<{ url: string }> {
    const existing = await this.subscriptionRepo.findOne({ where: { business_id: businessId } });

    if (existing?.stripe_subscription_id && ['active', 'past_due'].includes(existing.status)) {
      await this.changePlan(businessId, dto.plan, dto.billing_cycle);
      return { url: this.frontendUrl() + '/settings?billing=updated' };
    }

    const priceId = this.requirePrice(dto.plan, dto.billing_cycle);

    let customerId = existing?.stripe_customer_id ?? null;
    if (!customerId) {
      const customer = await this.stripe.customers.create({
        email: dto.email,
        metadata: { business_id: businessId, clerk_user_id: userId },
      });
      customerId = customer.id;
    }

    const metadata = {
      business_id: businessId,
      clerk_user_id: userId,
      plan: dto.plan,
      billing_cycle: dto.billing_cycle,
    };

    // Phase 40.9 D: a friend who joined with a customer's link gets their first month discounted.
    // Stripe allows either a fixed discount or promotion codes, not both.
    const friendCoupon = existing?.stripe_subscription_id ? null : await this.referralsService.friendCouponFor(businessId, priceId);

    const session = await this.stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      client_reference_id: businessId,
      line_items: [{ price: priceId, quantity: 1 }],
      subscription_data: { metadata },
      metadata,
      ...(friendCoupon ? { discounts: [{ coupon: friendCoupon }] } : { allow_promotion_codes: true }),
      // Phase 40.9: unfinished checkouts expire after an hour so checkout recovery starts promptly.
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      success_url: this.frontendUrl() + '/billing/success?session_id={CHECKOUT_SESSION_ID}',
      cancel_url: this.frontendUrl() + (dto.cancel_path ?? '/pricing'),
    });
    if (!session.url) {
      throw new InternalServerErrorException('Could not start Stripe Checkout.');
    }

    // Remember the choice so the app can show it while payment confirms.
    if (existing) {
      await this.subscriptionRepo.update(existing.id, {
        stripe_customer_id: customerId,
        ...(existing.status === 'incomplete' ? { plan: dto.plan, billing_cycle: dto.billing_cycle } : {}),
      });
    } else {
      await this.subscriptionRepo.save(
        this.subscriptionRepo.create({
          business_id: businessId,
          stripe_customer_id: customerId,
          plan: dto.plan,
          billing_cycle: dto.billing_cycle,
          status: 'incomplete',
          currency: 'cad',
        }),
      );
    }

    this.logger.log(`Checkout started - business ${businessId} ${dto.plan}/${dto.billing_cycle}`);
    return { url: session.url };
  }

  /** Change plan or billing cycle for a business that already pays. */
  async changePlan(businessId: string, plan: Plan, cycle: BillingCycle): Promise<SubscriptionView> {
    const sub = await this.subscriptionRepo.findOne({ where: { business_id: businessId } });
    if (!sub) throw new NotFoundException('No subscription found for this business.');
    if (sub.is_comp) throw new BadRequestException('This is a complimentary account. Contact support to change it.');
    if (!sub.stripe_subscription_id) throw new BadRequestException('Choose a plan at checkout first.');

    const kind = classifyPlanChange({ plan: sub.plan, cycle: sub.billing_cycle }, { plan, cycle });
    const newPrice = this.requirePrice(plan, cycle);
    const stripeSub = await this.stripe.subscriptions.retrieve(sub.stripe_subscription_id);
    const current = planFromSubscription(stripeSub);
    if (!current?.itemId) throw new InternalServerErrorException('Stripe subscription has no plan item.');

    // Any booked change is replaced by this one.
    await this.releaseSchedule(sub);

    if (kind === 'none') {
      return this.getSubscription(businessId);
    }

    if (kind === 'immediate') {
      const updated = await this.stripe.subscriptions.update(sub.stripe_subscription_id, {
        items: [{ id: current.itemId, price: newPrice }],
        proration_behavior: 'always_invoice',
        cancel_at_period_end: false,
        metadata: { business_id: businessId, plan, billing_cycle: cycle },
      });
      await this.subscriptionRepo.update(sub.id, {
        plan,
        billing_cycle: cycle,
        cancel_at_period_end: false,
        current_period_end: periodEnd(updated),
        monthly_amount_cents: monthlyAmountCents(updated.items.data[0]?.price),
        scheduled_plan: null,
        scheduled_billing_cycle: null,
        scheduled_change_at: null,
        stripe_schedule_id: null,
      });
      await this.businessesService.applyPlan(businessId, plan);
      this.logger.log(`Upgrade applied - business ${businessId} -> ${plan}/${cycle}`);
      return this.getSubscription(businessId);
    }

    // Downgrade: keep the current price until the period ends, then switch.
    const schedule = await this.stripe.subscriptionSchedules.create({
      from_subscription: sub.stripe_subscription_id,
    });
    const phase = schedule.phases[0];
    await this.stripe.subscriptionSchedules.update(schedule.id, {
      end_behavior: 'release',
      phases: [
        {
          items: [{ price: current.priceId!, quantity: 1 }],
          start_date: phase.start_date,
          end_date: phase.end_date,
        },
        {
          items: [{ price: newPrice, quantity: 1 }],
          iterations: 1,
          metadata: { business_id: businessId, plan, billing_cycle: cycle },
        },
      ],
      metadata: { business_id: businessId },
    });
    await this.subscriptionRepo.update(sub.id, {
      scheduled_plan: plan,
      scheduled_billing_cycle: cycle,
      scheduled_change_at: fromUnix(phase.end_date),
      stripe_schedule_id: schedule.id,
      cancel_at_period_end: false,
    });
    this.logger.log(`Downgrade booked - business ${businessId} -> ${plan}/${cycle} at period end`);
    return this.getSubscription(businessId);
  }

  /** Drop a booked downgrade. */
  async cancelScheduledChange(businessId: string): Promise<SubscriptionView> {
    const sub = await this.subscriptionRepo.findOne({ where: { business_id: businessId } });
    if (!sub) throw new NotFoundException('No subscription found for this business.');
    await this.releaseSchedule(sub);
    return this.getSubscription(businessId);
  }

  private async releaseSchedule(sub: Subscription): Promise<void> {
    if (!sub.stripe_schedule_id) return;
    try {
      await this.stripe.subscriptionSchedules.release(sub.stripe_schedule_id);
    } catch (err: any) {
      // Already released or completed: nothing to undo.
      this.logger.warn(`Schedule release skipped (${sub.stripe_schedule_id}): ${err?.message ?? err}`);
    }
    await this.subscriptionRepo.update(sub.id, {
      stripe_schedule_id: null,
      scheduled_plan: null,
      scheduled_billing_cycle: null,
      scheduled_change_at: null,
    });
  }

  /** Cancel at the end of the paid period (data is kept, account becomes read only). */
  async cancelSubscription(businessId: string): Promise<SubscriptionView> {
    const sub = await this.requireStripeSub(businessId);
    await this.releaseSchedule(sub);
    await this.stripe.subscriptions.update(sub.stripe_subscription_id, { cancel_at_period_end: true });
    await this.subscriptionRepo.update(sub.id, { cancel_at_period_end: true });
    return this.getSubscription(businessId);
  }

  async resumeSubscription(businessId: string): Promise<SubscriptionView> {
    const sub = await this.requireStripeSub(businessId);
    await this.stripe.subscriptions.update(sub.stripe_subscription_id, { cancel_at_period_end: false });
    await this.subscriptionRepo.update(sub.id, { cancel_at_period_end: false });
    return this.getSubscription(businessId);
  }

  private async requireStripeSub(businessId: string): Promise<Subscription> {
    const sub = await this.subscriptionRepo.findOne({ where: { business_id: businessId } });
    if (!sub?.stripe_subscription_id) throw new NotFoundException('No active Stripe subscription for this business.');
    return sub;
  }

  async createPortalSession(businessId: string, returnUrl?: string): Promise<{ url: string }> {
    const sub = await this.subscriptionRepo.findOne({ where: { business_id: businessId } });
    if (!sub?.stripe_customer_id) {
      return { url: this.frontendUrl() + '/pricing' };
    }
    const session = await this.stripe.billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: returnUrl || this.frontendUrl() + '/settings',
    });
    return { url: session.url };
  }

  /** Grant or remove a complimentary (ambassador) account. Platform admin only. */
  async setComp(businessId: string, input: { plan: Plan; note?: string; enabled: boolean }): Promise<SubscriptionView> {
    const sub = await this.subscriptionRepo.findOne({ where: { business_id: businessId } });
    if (input.enabled) {
      if (sub?.stripe_subscription_id && ['active', 'past_due'].includes(sub.status)) {
        throw new ConflictException('This business already pays through Stripe. Cancel that first.');
      }
      const patch = {
        plan: input.plan,
        status: 'active' as SubscriptionStatus,
        is_comp: true,
        comp_note: input.note ?? null,
        past_due_since: null,
        read_only_since: null,
        cancel_at_period_end: false,
      };
      if (sub) await this.subscriptionRepo.update(sub.id, patch);
      else await this.subscriptionRepo.save(this.subscriptionRepo.create({ business_id: businessId, currency: 'cad', ...patch }));
      await this.businessesService.applyPlan(businessId, input.plan);
    } else if (sub?.is_comp) {
      await this.subscriptionRepo.update(sub.id, { is_comp: false, comp_note: null, status: 'read_only', read_only_since: new Date() });
    }
    return this.getSubscription(businessId);
  }

  async getSubscription(businessId: string): Promise<SubscriptionView> {
    const sub = await this.subscriptionRepo.findOne({ where: { business_id: businessId } });
    if (!sub) {
      return {
        status: 'none', plan: null, billing_cycle: null, current_period_end: null,
        cancel_at_period_end: false, scheduled_plan: null, scheduled_billing_cycle: null,
        scheduled_change_at: null, past_due_since: null, past_due_days_left: null,
        read_only_since: null, is_comp: false, has_stripe_customer: false,
        next_charge_cents: null, next_charge_at: null,
      };
    }
    const charges = sub.status === 'active' || sub.status === 'past_due';
    const nextPlan = sub.scheduled_plan ?? sub.plan;
    const nextCycle = sub.scheduled_billing_cycle ?? sub.billing_cycle;
    const nextCharge =
      charges && !sub.is_comp && !sub.cancel_at_period_end && sub.stripe_subscription_id
        ? PLAN_PRICE_CAD[nextPlan][nextCycle] * 100
        : null;
    return {
      status: sub.status,
      plan: sub.plan,
      billing_cycle: sub.billing_cycle,
      current_period_end: sub.current_period_end,
      cancel_at_period_end: sub.cancel_at_period_end,
      scheduled_plan: sub.scheduled_plan,
      scheduled_billing_cycle: sub.scheduled_billing_cycle,
      scheduled_change_at: sub.scheduled_change_at,
      past_due_since: sub.past_due_since,
      past_due_days_left: sub.status === 'past_due' ? pastDueDaysLeft(sub.past_due_since) : null,
      read_only_since: sub.read_only_since,
      is_comp: sub.is_comp,
      has_stripe_customer: !!sub.stripe_customer_id,
      next_charge_cents: nextCharge,
      next_charge_at: nextCharge !== null ? sub.current_period_end : null,
    };
  }

  // ==========================================================================
  // Webhooks
  // ==========================================================================

  async handleWebhook(rawBody: Buffer, signature: string): Promise<void> {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    let event: Stripe.Event;
    try {
      event = webhookSecret
        ? this.stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)
        : (JSON.parse(rawBody.toString()) as Stripe.Event);
    } catch (err) {
      this.logger.error('Stripe webhook signature verification failed', err);
      throw new BadRequestException('Invalid Stripe webhook signature');
    }
    await this.dispatchEvent(event);
  }

  /** Separated from signature checking so tests can drive it directly. */
  async dispatchEvent(event: Stripe.Event): Promise<void> {
    this.logger.log('Stripe webhook received: ' + event.type);
    switch (event.type) {
      case 'checkout.session.completed':
        return this.handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session);
      case 'checkout.session.expired':
        return this.handleCheckoutExpired(event.data.object as Stripe.Checkout.Session);
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        return this.handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
      case 'customer.subscription.deleted':
        return this.handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
      case 'invoice.payment_failed':
        return this.handlePaymentFailed(event.data.object as Stripe.Invoice);
      case 'invoice.paid':
      case 'invoice.payment_succeeded':
        return this.handlePaymentSucceeded(event.data.object as Stripe.Invoice, event.type);
      case 'invoice.upcoming':
        return this.handleInvoiceUpcoming(event.data.object as Stripe.Invoice);
      case 'charge.refunded':
        return this.handleChargeRefunded(event.data.object as Stripe.Charge);
      default:
        this.logger.log('Unhandled Stripe event: ' + event.type);
    }
  }

  /**
   * Find the local row for a Stripe subscription: by business_id metadata,
   * then by subscription id, then by customer id (metadata is missing on
   * subscriptions created outside our checkout, e.g. in the dashboard).
   */
  async findRowForStripe(ref: {
    businessId?: string | null;
    subscriptionId?: string | null;
    customerId?: string | null;
  }): Promise<Subscription | null> {
    if (ref.businessId) {
      const row = await this.subscriptionRepo.findOne({ where: { business_id: ref.businessId } });
      if (row) return row;
    }
    if (ref.subscriptionId) {
      const row = await this.subscriptionRepo.findOne({ where: { stripe_subscription_id: ref.subscriptionId } });
      if (row) return row;
    }
    if (ref.customerId) {
      const row = await this.subscriptionRepo.findOne({ where: { stripe_customer_id: ref.customerId } });
      if (row) return row;
    }
    return null;
  }

  /** Sync a finished Checkout session for this business (webhook may lag). */
  async confirmCheckout(businessId: string, sessionId: string): Promise<SubscriptionView> {
    const session = await this.stripe.checkout.sessions.retrieve(sessionId);
    const owner = session.metadata?.business_id ?? session.client_reference_id ?? null;
    if (owner !== businessId) throw new ForbiddenException('This checkout belongs to a different business.');
    if (session.status === 'complete') await this.handleCheckoutCompleted(session);
    return this.getSubscription(businessId);
  }

  private async handleCheckoutCompleted(session: Stripe.Checkout.Session): Promise<void> {
    const businessId = session.metadata?.business_id ?? session.client_reference_id ?? null;
    const subscriptionId = refId(session.subscription as any);
    if (!subscriptionId) {
      this.logger.warn('checkout.session.completed without a subscription - ignored');
      return;
    }
    const stripeSub = await this.stripe.subscriptions.retrieve(subscriptionId);
    await this.syncFromStripe(stripeSub, {
      businessId,
      customerEmail: session.customer_details?.email ?? null,
      fromCheckout: true,
    });
  }

  private async handleSubscriptionUpdated(stripeSub: Stripe.Subscription): Promise<void> {
    await this.syncFromStripe(stripeSub, { businessId: stripeSub.metadata?.business_id ?? null });
  }

  /**
   * Bring the local row in line with a Stripe subscription. Creates the row
   * when needed, always records stripe_subscription_id, and sets the business
   * mode from the plan.
   */
  async syncFromStripe(
    stripeSub: Stripe.Subscription,
    opts: { businessId?: string | null; customerEmail?: string | null; fromCheckout?: boolean },
  ): Promise<Subscription | null> {
    const customerId = refId(stripeSub.customer as any);
    let row = await this.findRowForStripe({
      businessId: opts.businessId,
      subscriptionId: stripeSub.id,
      customerId,
    });
    const businessId = row?.business_id ?? opts.businessId ?? null;
    if (!businessId) {
      this.logger.warn(`Stripe subscription ${stripeSub.id} has no matching business - ignored`);
      return null;
    }

    // An older, different subscription must not overwrite the live one.
    if (
      row?.stripe_subscription_id &&
      row.stripe_subscription_id !== stripeSub.id &&
      ['active', 'past_due'].includes(row.status) &&
      ['canceled', 'incomplete_expired'].includes(stripeSub.status)
    ) {
      this.logger.log(`Ignoring ended subscription ${stripeSub.id}; business ${businessId} uses ${row.stripe_subscription_id}`);
      return row;
    }

    const mapped = planFromSubscription(stripeSub);
    const status = mapStripeStatus(stripeSub.status, row?.status);
    const now = new Date();
    const patch: Partial<Subscription> = {
      stripe_subscription_id: stripeSub.id,
      stripe_customer_id: customerId ?? row?.stripe_customer_id ?? null,
      status,
      current_period_end: periodEnd(stripeSub),
      cancel_at_period_end: !!stripeSub.cancel_at_period_end,
      monthly_amount_cents: monthlyAmountCents(stripeSub.items?.data?.[0]?.price),
      is_comp: false,
      past_due_since:
        status === 'past_due' || status === 'read_only' ? row?.past_due_since ?? now : null,
      read_only_since: status === 'read_only' || status === 'cancelled' ? row?.read_only_since ?? now : null,
    };
    if (mapped) {
      patch.plan = mapped.plan;
      patch.billing_cycle = mapped.cycle;
    }
    if (opts.customerEmail) patch.customer_email = opts.customerEmail;

    // A booked downgrade has taken effect, or the schedule is gone.
    const scheduleId = refId((stripeSub as any).schedule);
    const downgradeLanded =
      !!row?.scheduled_plan && !!mapped && mapped.plan === row.scheduled_plan && mapped.cycle === row.scheduled_billing_cycle;
    if (downgradeLanded || (!scheduleId && row?.stripe_schedule_id)) {
      patch.scheduled_plan = null;
      patch.scheduled_billing_cycle = null;
      patch.scheduled_change_at = null;
      patch.stripe_schedule_id = null;
    }

    if (row) {
      await this.subscriptionRepo.update(row.id, patch as any);
    } else {
      row = await this.subscriptionRepo.save(
        this.subscriptionRepo.create({ business_id: businessId, currency: 'cad', ...patch }),
      );
    }

    if (mapped && (status === 'active' || status === 'past_due')) {
      await this.businessesService.applyPlan(businessId, mapped.plan, { completeOnboarding: opts.fromCheckout });
    }

    this.logger.log(`Subscription synced - business ${businessId} ${mapped?.plan ?? '?'} ${status} (${stripeSub.id})`);
    return this.subscriptionRepo.findOne({ where: { business_id: businessId } });
  }

  /** Only the matching subscription can cancel a business. */
  private async handleSubscriptionDeleted(stripeSub: Stripe.Subscription): Promise<void> {
    const row = await this.subscriptionRepo.findOne({ where: { stripe_subscription_id: stripeSub.id } });
    if (!row) {
      this.logger.log(`customer.subscription.deleted for unknown subscription ${stripeSub.id} - ignored`);
      return;
    }
    await this.subscriptionRepo.update(row.id, {
      status: 'cancelled',
      cancel_at_period_end: false,
      read_only_since: row.read_only_since ?? new Date(),
      stripe_schedule_id: null,
      scheduled_plan: null,
      scheduled_billing_cycle: null,
      scheduled_change_at: null,
    });
    this.logger.log(`Subscription ended - business ${row.business_id} (${stripeSub.id})`);

    const email = row.customer_email ?? (await this.customerEmail(refId(stripeSub.customer as any)));
    if (email) {
      this.bus.emit('subscription.cancelled', { email, business_id: row.business_id, plan: row.plan });
      void this.emailService.sendCancellationConfirmation(email, {
        firstName: await this.firstName(refId(stripeSub.customer as any)),
        planName: PLAN_LABEL[row.plan],
        accessEndDate: formatDate(new Date()),
        resubscribeUrl: this.frontendUrl() + '/settings',
      });
    }
  }

  private async handlePaymentFailed(invoice: Stripe.Invoice): Promise<void> {
    const row = await this.findRowForStripe({
      subscriptionId: refId(invoice.subscription as any),
      customerId: refId(invoice.customer as any),
    });
    if (!row || row.is_comp) return;
    if (row.status !== 'read_only') {
      await this.subscriptionRepo.update(row.id, {
        status: 'past_due',
        past_due_since: row.past_due_since ?? new Date(),
      });
    }
    this.logger.log(`Payment failed - business ${row.business_id}`);
    const email = row.customer_email ?? (await this.customerEmail(refId(invoice.customer as any)));
    if (email) {
      const props = {
        firstName: await this.firstName(refId(invoice.customer as any)),
        amount: formatAmount(invoice.amount_due, invoice.currency ?? 'cad'),
        planName: PLAN_LABEL[row.plan],
        nextRetryDate: invoice.next_payment_attempt ? formatDate(new Date(invoice.next_payment_attempt * 1000)) : undefined,
        portalUrl: this.frontendUrl() + '/settings',
      };
      void this.emailService.sendPaymentFailed(email, props);
      // Dunning journey follow-ups reuse the same email props.
      this.bus.emit('payment.failed', { email, business_id: row.business_id, plan: row.plan, ...props, first_name: props.firstName });
    }
  }

  private async handlePaymentSucceeded(invoice: Stripe.Invoice, type: string): Promise<void> {
    const row = await this.findRowForStripe({
      subscriptionId: refId(invoice.subscription as any),
      customerId: refId(invoice.customer as any),
    });
    if (!row) return;

    if (row.status === 'past_due' || row.status === 'read_only') {
      await this.subscriptionRepo.update(row.id, { status: 'active', past_due_since: null, read_only_since: null });
      this.logger.log(`Payment recovered - business ${row.business_id} active again`);
    }

    // Referral commission and receipt once per invoice (Stripe sends both events).
    if (type !== 'invoice.paid') return;
    if ((invoice.amount_paid ?? 0) > 0) {
      const email = row.customer_email ?? (await this.customerEmail(refId(invoice.customer as any)));
      if (email) {
        // Goal for checkout recovery / dunning / nurture; implied consent (purchase) for 2 years.
        this.bus.emit('payment.succeeded', {
          email, business_id: row.business_id, plan: row.plan, amount_cents: invoice.amount_paid, consent_source: 'purchase',
        });
        const start = fromUnix(invoice.period_start);
        const end = fromUnix(invoice.period_end);
        void this.emailService.sendReceipt(email, {
          firstName: await this.firstName(refId(invoice.customer as any)),
          amount: formatAmount(invoice.amount_paid, invoice.currency ?? 'cad'),
          planName: PLAN_LABEL[row.plan],
          periodLabel: start && end && end > start ? `${formatDate(start)} to ${formatDate(end)}` : formatDate(new Date()),
          paidOn: formatDate(new Date()),
          invoiceUrl: invoice.hosted_invoice_url ?? undefined,
          billingUrl: this.frontendUrl() + '/settings',
        });
      }
    }
    try {
      // Commission is on what the customer actually paid, before tax; held 30 days.
      const line = invoice.lines?.data?.find((l) => l.period?.start && l.period?.end);
      await this.referralsService.processPaymentCommission(row.business_id, {
        invoiceId: invoice.id ?? null,
        paidCents: Math.max(0, (invoice.amount_paid ?? 0) - (invoice.tax ?? 0)),
        periodStart: fromUnix(line?.period?.start ?? invoice.period_start) ?? new Date(),
        periodEnd: fromUnix(line?.period?.end ?? invoice.period_end) ?? new Date(),
        customerId: refId(invoice.customer as any),
      });
    } catch (err) {
      this.logger.error('Failed to process referral commission', err);
    }
  }

  /**
   * Phase 40.9 D: a refund takes back the partner commission on that
   * payment (voided if not yet paid, otherwise a negative line on the next
   * payout) and cancels a friend's pending referral credit.
   */
  private async handleChargeRefunded(charge: Stripe.Charge): Promise<void> {
    const invoiceId = refId(charge.invoice as any);
    if (!invoiceId) return;
    try {
      const tax = await this.invoiceTax(invoiceId);
      const paid = Math.max(0, (charge.amount ?? 0) - tax);
      const refunded = Math.min(paid, charge.amount_refunded ?? 0);
      await this.referralsService.onRefund(invoiceId, paid, refunded);
    } catch (err) {
      this.logger.error('Failed to apply refund to referrals', err);
    }
  }

  private async invoiceTax(invoiceId: string): Promise<number> {
    try {
      const inv = await this.stripe.invoices.retrieve(invoiceId);
      return inv.tax ?? 0;
    } catch {
      return 0;
    }
  }

  private async handleInvoiceUpcoming(invoice: Stripe.Invoice): Promise<void> {
    const row = await this.findRowForStripe({
      subscriptionId: refId(invoice.subscription as any),
      customerId: refId(invoice.customer as any),
    });
    const email = row?.customer_email ?? (await this.customerEmail(refId(invoice.customer as any)));
    if (!email) return;
    this.bus.emit('upcoming.payment', { email, business_id: row?.business_id ?? null, plan: row?.plan ?? null });
    void this.emailService.sendUpcomingPayment(email, {
      firstName: await this.firstName(refId(invoice.customer as any)),
      amount: formatAmount(invoice.amount_due, invoice.currency ?? 'cad'),
      renewalDate: invoice.period_end ? formatDate(new Date(invoice.period_end * 1000)) : 'your next billing date',
      planName: PLAN_LABEL[row?.scheduled_plan ?? row?.plan ?? 'basic'],
      portalUrl: this.frontendUrl() + '/settings',
    });
  }

  /**
   * Phase 40.9: an unfinished checkout starts the checkout-recovery journey
   * (reminders at ~1h, 1d, 3d; exits on payment). Nothing is sent from
   * here, so turning the journey off stops the reminders.
   */
  private async handleCheckoutExpired(session: Stripe.Checkout.Session): Promise<void> {
    const businessId = session.metadata?.business_id ?? session.client_reference_id ?? null;
    const email = session.customer_details?.email ?? session.customer_email ?? (await this.customerEmail(refId(session.customer as any)));
    const plan = session.metadata?.plan as Plan | undefined;
    const cycle = session.metadata?.billing_cycle as BillingCycle | undefined;
    if (!email || !plan || !cycle) return;
    if (businessId) {
      const row = await this.subscriptionRepo.findOne({ where: { business_id: businessId } });
      if (row && ['active', 'past_due'].includes(row.status) && !row.is_comp) return; // already paying
    }
    const firstName = session.customer_details?.name?.split(' ')[0] || (await this.firstName(refId(session.customer as any)));
    this.bus.emit('checkout.abandoned', {
      email, business_id: businessId, plan, first_name: firstName === 'there' ? null : firstName,
      firstName, planName: PLAN_LABEL[plan], checkoutUrl: this.frontendUrl() + `/pricing?plan=${plan}&cycle=${cycle}`,
      consent_source: 'checkout started',
    });
  }

  /** First name from the Stripe customer, or "there". */
  private async firstName(customerId: string | null): Promise<string> {
    if (!customerId) return 'there';
    try {
      const customer = await this.stripe.customers.retrieve(customerId);
      if (customer.deleted) return 'there';
      return (customer as Stripe.Customer).name?.trim().split(/\s+/)[0] || 'there';
    } catch {
      return 'there';
    }
  }

  private async customerEmail(customerId: string | null): Promise<string | null> {
    if (!customerId) return null;
    try {
      const customer = await this.stripe.customers.retrieve(customerId);
      if (customer.deleted) return null;
      return (customer as Stripe.Customer).email ?? null;
    } catch {
      return null;
    }
  }
}
