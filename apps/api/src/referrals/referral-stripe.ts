import { Injectable, Logger } from '@nestjs/common';
import Stripe from 'stripe';
import { generatePartnerToken } from './partner-dashboard.helper';

/**
 * Phase 40.9 D — the Stripe calls the referral program makes: a coupon for
 * the friend's first month and a customer-balance credit for the referrer.
 * Never payouts or transfers: partner money is sent by Ade himself.
 */
@Injectable()
export class ReferralStripe {
  private readonly logger = new Logger(ReferralStripe.name);
  client: Stripe;
  readonly enabled = !!process.env.STRIPE_SECRET_KEY;

  constructor() {
    this.client = new Stripe(process.env.STRIPE_SECRET_KEY ?? 'sk_test_placeholder', { apiVersion: '2023-10-16' });
  }

  /** Test hook. */
  setClient(client: Stripe): void {
    this.client = client;
  }

  /** A one-time coupon worth `cents` off (CAD), created once and reused by id. */
  async friendCoupon(cents: number, pct: number): Promise<string> {
    const id = `tempo-referral-friend-${cents}-cad`;
    try {
      await this.client.coupons.retrieve(id);
      return id;
    } catch {
      try {
        await this.client.coupons.create({
          id, amount_off: cents, currency: 'cad', duration: 'once',
          name: `Referral: ${pct}% off your first month`,
          metadata: { program: 'customer_referral' },
        });
      } catch (err) {
        // Created by a parallel request: fine. Anything else bubbles up.
        if (!/already exists/i.test((err as Error).message)) throw err;
      }
      return id;
    }
  }

  /** Price amount and interval for a price id. */
  async price(priceId: string): Promise<{ unit_amount: number; interval: string; interval_count: number } | null> {
    try {
      const p = await this.client.prices.retrieve(priceId);
      return { unit_amount: p.unit_amount ?? 0, interval: p.recurring?.interval ?? 'month', interval_count: p.recurring?.interval_count ?? 1 };
    } catch (err) {
      this.logger.warn(`Could not read price ${priceId}: ${(err as Error).message}`);
      return null;
    }
  }

  /** Credit (negative balance) the customer's next invoices. Idempotent per referral. */
  async credit(customerId: string, cents: number, description: string, idempotencyKey: string, metadata: Record<string, string>): Promise<string> {
    const txn = await this.client.customers.createBalanceTransaction(
      customerId,
      { amount: -Math.abs(cents), currency: 'cad', description, metadata },
      { idempotencyKey },
    );
    return txn.id;
  }

  /** Card fingerprint used to pay an invoice (fraud check), if any. */
  async invoiceCardFingerprint(invoiceId: string): Promise<string | null> {
    try {
      const inv = await this.client.invoices.retrieve(invoiceId, { expand: ['charge'] });
      const charge = inv.charge as Stripe.Charge | null;
      return charge && typeof charge === 'object' ? charge.payment_method_details?.card?.fingerprint ?? null : null;
    } catch {
      return null;
    }
  }

  /** Card fingerprints saved on a customer (fraud check). */
  async customerCardFingerprints(customerId: string): Promise<string[]> {
    try {
      const list = await this.client.paymentMethods.list({ customer: customerId, type: 'card', limit: 10 });
      return list.data.map((m) => m.card?.fingerprint).filter((f): f is string => !!f);
    } catch {
      return [];
    }
  }
}

export function frontendUrl(): string {
  return process.env.FRONTEND_URL?.split(',')[0]?.trim() || 'https://gettempo.ca';
}

/** Signed partner dashboard link, or the sign-in page when signing isn't configured. */
export function partnerDashboardUrl(email: string): string {
  try {
    return `${frontendUrl()}/partner-dashboard?token=${encodeURIComponent(generatePartnerToken(email))}`;
  } catch {
    return `${frontendUrl()}/partner-dashboard`;
  }
}

export function money(n: number | string): string {
  return `$${Number(n).toFixed(2)}`;
}
