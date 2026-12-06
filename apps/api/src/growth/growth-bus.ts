import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Contact } from './contact.entity';
import { GrowthSettings } from './growth-settings.entity';
import { ContactsService } from './contacts.service';
import { GrowthGateService } from './growth-gate.service';

export const GROWTH_EVENTS_QUEUE = 'growth-events';

/** Every event journeys and campaigns can react to. */
export const GROWTH_EVENTS = {
  'user.signed_up': 'Someone signs up',
  'onboarding.completed': 'Onboarding finished',
  'checkout.abandoned': 'Checkout not finished',
  'payment.succeeded': 'Payment succeeded',
  'payment.failed': 'Payment failed',
  'upcoming.payment': 'Payment coming up',
  'subscription.cancelled': 'Subscription cancelled',
  'ai.cap_warning': 'AI allowance nearly used (80%)',
  'ai.cap_reached': 'AI allowance used up',
  'bank.not_connected': 'No bank connected after N days',
  'plan.limit_reached': 'Plan limit reached',
  'autopilot.first_win': 'Autopilot sorted its first transactions',
  'setup.completed': 'Getting started checklist finished',
  'lead.created': 'New inbound lead',
  'lead.cold_created': 'New cold lead',
  'lead.scored_hot': 'Lead scored hot',
  'lead.replied': 'Lead replied (marked contacted)',
  'contact.unsubscribed': 'Unsubscribed',
  'segment.joined': 'Joined a segment',
  'date': 'A date (yearly)',
  'partner.approved': 'Partner approved',
  'referral.signed_up': 'Referred friend signed up',
} as const;

export type GrowthEventType = keyof typeof GROWTH_EVENTS;

export interface GrowthEventPayload {
  email?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  company?: string | null;
  business_id?: string | null;
  lead_id?: string | null;
  partner_id?: string | null;
  [k: string]: unknown;
}

/**
 * Phase 40.9 B — fire-and-forget event bus. Producers (billing, leads,
 * webhooks...) call emit(); GrowthEventsProcessor consumes from Redis, so
 * an event is never lost if a step fails and producers never wait.
 */
@Injectable()
export class GrowthBus {
  private readonly logger = new Logger(GrowthBus.name);
  constructor(@InjectQueue(GROWTH_EVENTS_QUEUE) private readonly queue: Queue) {}

  emit(type: GrowthEventType, payload: GrowthEventPayload): void {
    const email = payload.email?.toLowerCase().trim() || null;
    this.queue
      .add(type, { type, payload: { ...payload, email }, at: new Date().toISOString() }, { removeOnComplete: 1000, removeOnFail: 500, attempts: 3, backoff: { type: 'exponential', delay: 5000 } })
      .catch((err) => this.logger.error(`Could not queue ${type}: ${(err as Error).message}`));
  }
}

/**
 * Throttled product signals from hot paths (guards). Each fires at most
 * once per business per period, so a customer who keeps hitting a limit
 * does not flood the event log or their inbox.
 */
@Injectable()
export class GrowthSignals {
  private readonly logger = new Logger(GrowthSignals.name);
  private readonly recent = new Map<string, number>();
  constructor(private readonly bus: GrowthBus, private readonly dataSource: DataSource) {}

  private async once(type: GrowthEventType, businessId: string, sinceMs: number, payload: GrowthEventPayload): Promise<void> {
    const key = `${type}:${businessId}`;
    const now = Date.now();
    if ((this.recent.get(key) ?? 0) > now - sinceMs) return;
    this.recent.set(key, now);
    try {
      const seen = await this.dataSource.query(
        `SELECT 1 FROM growth_events WHERE type = $1 AND payload->>'business_id' = $2 AND created_at >= $3 LIMIT 1`,
        [type, businessId, new Date(now - sinceMs)],
      );
      if (seen.length) return;
      this.bus.emit(type, { ...payload, business_id: businessId });
    } catch (err) {
      this.logger.warn(`signal ${type} skipped: ${(err as Error).message}`);
    }
  }

  /** AI allowance: warning at 80%, reached at 100%; once per business per calendar month. */
  aiUsage(businessId: string, email: string | null | undefined, plan: string | null | undefined, used: number, cap: number): void {
    if (!email || !cap) return;
    const monthMs = (() => { const d = new Date(); return Date.now() - Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); })();
    const app = (process.env.FRONTEND_URL || 'https://gettempo.ca').split(',')[0].trim();
    const base = { email, plan: plan ?? null, usageCount: used, cap, pricingUrl: `${app}/pricing` };
    if (used >= cap) void this.once('ai.cap_reached', businessId, monthMs, { ...base, percentage: 100, isAtCap: true });
    else if (used >= Math.ceil(cap * 0.8)) void this.once('ai.cap_warning', businessId, monthMs, { ...base, percentage: Math.round((used / cap) * 100), isAtCap: false });
  }

  /** Plan limit hit (feature not on plan): once per business per feature per day. */
  planLimit(businessId: string, email: string | null | undefined, plan: string | null | undefined, feature: string): void {
    if (!email) return;
    void this.once('plan.limit_reached', `${businessId}`, 86_400_000, { email, plan: plan ?? null, feature, limit_name: feature.replace(/_/g, ' ') });
  }
}

/** Global: the bus, contacts and the sending gate are used by billing, leads, campaigns and journeys alike. */
@Global()
@Module({
  imports: [BullModule.registerQueue({ name: GROWTH_EVENTS_QUEUE }), TypeOrmModule.forFeature([Contact, GrowthSettings])],
  providers: [GrowthBus, GrowthSignals, ContactsService, GrowthGateService],
  exports: [GrowthBus, GrowthSignals, ContactsService, GrowthGateService],
})
export class GrowthBusModule {}
