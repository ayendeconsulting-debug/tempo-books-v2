import { BillingService } from './billing.service';
import { FakeRepo } from '../test-utils/fake-repo';
import { Subscription } from '../entities/subscription.entity';

const ENV = {
  STRIPE_BASIC_MONTHLY_PRICE_ID: 'price_bm',
  STRIPE_PRO_MONTHLY_PRICE_ID: 'price_pm',
  STRIPE_BUSINESS_MONTHLY_PRICE_ID: 'price_xm',
  STRIPE_BUSINESS_ANNUAL_PRICE_ID: 'price_xa',
};

function stripeSub(over: any = {}): any {
  return {
    id: 'sub_new',
    customer: 'cus_1',
    status: 'active',
    metadata: {},
    cancel_at_period_end: false,
    current_period_end: 1_900_000_000,
    items: { data: [{ id: 'si_1', price: { id: 'price_pm', unit_amount: 2900, recurring: { interval: 'month' } } }] },
    ...over,
  };
}

function event(type: string, object: any): any {
  return { type, data: { object } };
}

describe('BillingService webhooks', () => {
  let repo: FakeRepo<Subscription>;
  let businesses: { applyPlan: jest.Mock };
  let emails: Record<string, jest.Mock>;
  let referrals: { processPaymentCommission: jest.Mock; friendCouponFor: jest.Mock; onRefund: jest.Mock };
  let service: BillingService;
  let bus: { emit: jest.Mock };
  const saved = { ...process.env };

  beforeEach(() => {
    Object.assign(process.env, ENV);
    repo = new FakeRepo<Subscription>();
    businesses = { applyPlan: jest.fn() };
    emails = {
      sendCancellationConfirmation: jest.fn(),
      sendPaymentFailed: jest.fn(),
      sendUpcomingPayment: jest.fn(),
      sendAbandonedCart: jest.fn(),
    };
    referrals = { processPaymentCommission: jest.fn(), friendCouponFor: jest.fn().mockResolvedValue(null), onRefund: jest.fn() };
    bus = { emit: jest.fn() };
    service = new BillingService(repo as any, emails as any, referrals as any, businesses as any, bus as any);
    service.setStripeClient({
      subscriptions: { retrieve: jest.fn(async () => stripeSub()) },
      customers: { retrieve: jest.fn(async () => ({ deleted: false, email: 'owner@example.com' })) },
    } as any);
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  it('saves stripe_subscription_id on subscription.updated', async () => {
    repo.rows.push({ id: 'r1', business_id: 'b1', stripe_customer_id: 'cus_1', stripe_subscription_id: null, status: 'incomplete', plan: 'basic' } as any);
    await service.dispatchEvent(event('customer.subscription.updated', stripeSub({ metadata: { business_id: 'b1' } })));
    expect(repo.rows[0]).toMatchObject({ stripe_subscription_id: 'sub_new', status: 'active', plan: 'pro', billing_cycle: 'monthly', monthly_amount_cents: 2900 });
    expect(businesses.applyPlan).toHaveBeenCalledWith('b1', 'pro', { completeOnboarding: undefined });
  });

  it('falls back to stripe_customer_id when metadata.business_id is missing', async () => {
    repo.rows.push({ id: 'r1', business_id: 'b7', stripe_customer_id: 'cus_1', status: 'active', plan: 'basic' } as any);
    await service.dispatchEvent(event('customer.subscription.updated', stripeSub({ metadata: {} })));
    expect(repo.rows[0]).toMatchObject({ business_id: 'b7', plan: 'pro', stripe_subscription_id: 'sub_new' });
  });

  it('ignores subscriptions with no matching business', async () => {
    await service.dispatchEvent(event('customer.subscription.updated', stripeSub({ customer: 'cus_unknown' })));
    expect(repo.rows).toHaveLength(0);
    expect(businesses.applyPlan).not.toHaveBeenCalled();
  });

  it('checkout.session.completed activates the plan and completes onboarding', async () => {
    repo.rows.push({ id: 'r1', business_id: 'b1', stripe_customer_id: 'cus_1', status: 'incomplete', plan: 'basic' } as any);
    await service.dispatchEvent(event('checkout.session.completed', {
      metadata: { business_id: 'b1' }, subscription: 'sub_new', customer_details: { email: 'a@b.co' },
    }));
    expect(repo.rows[0]).toMatchObject({ status: 'active', plan: 'pro', customer_email: 'a@b.co' });
    expect(businesses.applyPlan).toHaveBeenCalledWith('b1', 'pro', { completeOnboarding: true });
  });

  it('subscription.deleted only cancels the matching subscription', async () => {
    repo.rows.push({ id: 'r1', business_id: 'b1', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_live', status: 'active', plan: 'pro' } as any);
    await service.dispatchEvent(event('customer.subscription.deleted', stripeSub({ id: 'sub_old', status: 'canceled' })));
    expect(repo.rows[0].status).toBe('active');

    await service.dispatchEvent(event('customer.subscription.deleted', stripeSub({ id: 'sub_live', status: 'canceled' })));
    expect(repo.rows[0].status).toBe('cancelled');
    expect(repo.rows[0].read_only_since).toBeInstanceOf(Date);
  });

  it('an ended old subscription does not overwrite the live one', async () => {
    repo.rows.push({ id: 'r1', business_id: 'b1', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_live', status: 'active', plan: 'business' } as any);
    await service.dispatchEvent(event('customer.subscription.updated', stripeSub({ id: 'sub_old', status: 'canceled' })));
    expect(repo.rows[0]).toMatchObject({ stripe_subscription_id: 'sub_live', status: 'active', plan: 'business' });
  });

  it('payment failed sets past_due and keeps the first past_due date', async () => {
    const first = new Date('2026-01-01');
    repo.rows.push({ id: 'r1', business_id: 'b1', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_live', status: 'active', plan: 'pro' } as any);
    await service.dispatchEvent(event('invoice.payment_failed', { subscription: 'sub_live', customer: 'cus_1', amount_due: 2900, currency: 'cad' }));
    expect(repo.rows[0].status).toBe('past_due');
    repo.rows[0].past_due_since = first;
    await service.dispatchEvent(event('invoice.payment_failed', { subscription: 'sub_live', customer: 'cus_1', amount_due: 2900, currency: 'cad' }));
    expect(repo.rows[0].past_due_since).toBe(first);
  });

  it('payment failed never touches comp accounts', async () => {
    repo.rows.push({ id: 'r1', business_id: 'b1', stripe_customer_id: 'cus_1', status: 'active', plan: 'pro', is_comp: true } as any);
    await service.dispatchEvent(event('invoice.payment_failed', { customer: 'cus_1', amount_due: 0, currency: 'cad' }));
    expect(repo.rows[0].status).toBe('active');
  });

  it('a successful payment reopens a read_only business; commission only on invoice.paid', async () => {
    repo.rows.push({ id: 'r1', business_id: 'b1', stripe_subscription_id: 'sub_live', status: 'read_only', plan: 'pro', read_only_since: new Date() } as any);
    await service.dispatchEvent(event('invoice.payment_succeeded', { subscription: 'sub_live', customer: 'cus_1' }));
    expect(repo.rows[0]).toMatchObject({ status: 'active', read_only_since: null, past_due_since: null });
    expect(referrals.processPaymentCommission).not.toHaveBeenCalled();
    await service.dispatchEvent(event('invoice.paid', { subscription: 'sub_live', customer: 'cus_1' }));
    expect(referrals.processPaymentCommission).toHaveBeenCalledTimes(1);
  });

  it('a refund is passed to referrals with what was paid and refunded', async () => {
    await service.dispatchEvent(event('charge.refunded', { invoice: 'in_1', amount: 2900, amount_refunded: 1450 }));
    expect(referrals.onRefund).toHaveBeenCalledWith('in_1', 2900, 1450);
    await service.dispatchEvent(event('charge.refunded', { invoice: null, amount: 2900, amount_refunded: 2900 }));
    expect(referrals.onRefund).toHaveBeenCalledTimes(1);
  });

  describe('comp accounts', () => {
    it('turns comp on with no Stripe subscription and sets the mode', async () => {
      const view = await service.setComp('b9', { plan: 'business', enabled: true, note: 'Ambassador' });
      expect(repo.rows[0]).toMatchObject({ business_id: 'b9', plan: 'business', status: 'active', is_comp: true, comp_note: 'Ambassador' });
      expect(businesses.applyPlan).toHaveBeenCalledWith('b9', 'business');
      expect(view.status).toBe('active');
    });

    it('refuses comp for a business already paying through Stripe', async () => {
      repo.rows.push({ id: 'r1', business_id: 'b1', stripe_subscription_id: 'sub_live', status: 'active', plan: 'pro' } as any);
      await expect(service.setComp('b1', { plan: 'pro', enabled: true })).rejects.toThrow('already pays');
    });

    it('turning comp off makes the business read only (data kept)', async () => {
      repo.rows.push({ id: 'r1', business_id: 'b1', status: 'active', plan: 'pro', is_comp: true } as any);
      await service.setComp('b1', { plan: 'pro', enabled: false });
      expect(repo.rows[0]).toMatchObject({ is_comp: false, status: 'read_only' });
    });
  });

  it('getSubscription returns a view, never a 404', async () => {
    const none = await service.getSubscription('nobody');
    expect(none.status).toBe('none');
  });
});
