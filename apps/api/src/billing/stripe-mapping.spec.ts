import {
  classifyPlanChange,
  mapStripeStatus,
  monthlyAmountCents,
  periodEnd,
  planFromPriceId,
  planFromSubscription,
  priceEnvName,
  priceIdFor,
  refId,
} from './stripe-mapping';

const env = {
  STRIPE_BASIC_MONTHLY_PRICE_ID: 'price_bm',
  STRIPE_BASIC_ANNUAL_PRICE_ID: 'price_ba',
  STRIPE_PRO_MONTHLY_PRICE_ID: 'price_pm',
  STRIPE_PRO_ANNUAL_PRICE_ID: 'price_pa',
  STRIPE_BUSINESS_MONTHLY_PRICE_ID: 'price_xm',
  STRIPE_BUSINESS_ANNUAL_PRICE_ID: 'price_xa',
};

describe('stripe-mapping', () => {
  it('names the price env vars', () => {
    expect(priceEnvName('pro', 'annual')).toBe('STRIPE_PRO_ANNUAL_PRICE_ID');
    expect(priceIdFor('business', 'monthly', env)).toBe('price_xm');
    expect(priceIdFor('basic', 'monthly', {})).toBeNull();
  });

  it('maps a price id back to plan and cycle', () => {
    expect(planFromPriceId('price_pa', env)).toEqual({ plan: 'pro', cycle: 'annual' });
    expect(planFromPriceId('price_other', env)).toBeNull();
    expect(planFromPriceId(null, env)).toBeNull();
  });

  it('finds our plan item on a subscription', () => {
    const sub: any = { metadata: {}, items: { data: [{ id: 'si_x', price: { id: 'price_addon' } }, { id: 'si_1', price: { id: 'price_bm' } }] } };
    expect(planFromSubscription(sub, env)).toEqual({ plan: 'basic', cycle: 'monthly', priceId: 'price_bm', itemId: 'si_1' });
  });

  it('maps Stripe statuses', () => {
    expect(mapStripeStatus('active')).toBe('active');
    expect(mapStripeStatus('past_due')).toBe('past_due');
    expect(mapStripeStatus('unpaid', 'active')).toBe('past_due');
    expect(mapStripeStatus('incomplete')).toBe('incomplete');
    expect(mapStripeStatus('canceled')).toBe('cancelled');
    expect(mapStripeStatus('incomplete_expired')).toBe('cancelled');
  });

  it('keeps read_only while Stripe still says past_due', () => {
    expect(mapStripeStatus('past_due', 'read_only')).toBe('read_only');
    expect(mapStripeStatus('active', 'read_only')).toBe('active');
  });

  it('classifies upgrades and downgrades', () => {
    expect(classifyPlanChange({ plan: 'basic', cycle: 'monthly' }, { plan: 'pro', cycle: 'monthly' })).toBe('immediate');
    expect(classifyPlanChange({ plan: 'business', cycle: 'monthly' }, { plan: 'pro', cycle: 'annual' })).toBe('period_end');
    expect(classifyPlanChange({ plan: 'pro', cycle: 'monthly' }, { plan: 'pro', cycle: 'annual' })).toBe('immediate');
    expect(classifyPlanChange({ plan: 'pro', cycle: 'annual' }, { plan: 'pro', cycle: 'monthly' })).toBe('period_end');
    expect(classifyPlanChange({ plan: 'pro', cycle: 'annual' }, { plan: 'pro', cycle: 'annual' })).toBe('none');
  });

  it('normalises annual prices to monthly', () => {
    expect(monthlyAmountCents({ unit_amount: 2900, recurring: { interval: 'month' } } as any)).toBe(2900);
    expect(monthlyAmountCents({ unit_amount: 29000, recurring: { interval: 'year' } } as any)).toBe(2417);
    expect(monthlyAmountCents(null)).toBe(0);
  });

  it('reads current_period_end from the subscription or its item', () => {
    expect(periodEnd({ current_period_end: 1_800_000_000, items: { data: [] } } as any)?.getTime()).toBe(1_800_000_000_000);
    expect(periodEnd({ items: { data: [{ current_period_end: 1_700_000_000 }] } } as any)?.getTime()).toBe(1_700_000_000_000);
  });

  it('reads ids from refs', () => {
    expect(refId('cus_1')).toBe('cus_1');
    expect(refId({ id: 'cus_2' })).toBe('cus_2');
    expect(refId(null)).toBeNull();
  });
});
