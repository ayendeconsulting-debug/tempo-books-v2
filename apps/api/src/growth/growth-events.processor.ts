import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Job } from 'bullmq';
import { IsNull, Repository } from 'typeorm';
import { Lead } from '../command-center/lead.entity';
import { HubSpotClient } from '../integrations/hubspot.client';
import type { ConsentType } from './contact.entity';
import { ContactsService, type ContactInput } from './contacts.service';
import { GrowthEvent } from './growth-event.entity';
import { GROWTH_EVENTS_QUEUE, type GrowthEventPayload, type GrowthEventType } from './growth-bus';
import { JourneysService } from './journeys.service';

interface GrowthJob { type: GrowthEventType; payload: GrowthEventPayload; at: string }

/**
 * CASL: what each event proves. Purchase = implied consent for 2 years;
 * an inquiry (sign-up, lead form, partner application) = 6 months;
 * a payload may carry consent: 'express' when the person ticked the box.
 */
const CONSENT_BY_EVENT: Partial<Record<GrowthEventType, ConsentType>> = {
  'user.signed_up': 'implied_inquiry',
  'checkout.abandoned': 'implied_inquiry',
  'payment.succeeded': 'implied_purchase',
  'lead.created': 'implied_inquiry',
  'lead.cold_created': 'cold',
  'partner.approved': 'implied_inquiry',
};

const KIND_BY_EVENT: Partial<Record<GrowthEventType, ContactInput['kind']>> = {
  'user.signed_up': 'customer', 'onboarding.completed': 'customer', 'checkout.abandoned': 'customer',
  'payment.succeeded': 'customer', 'payment.failed': 'customer', 'upcoming.payment': 'customer',
  'subscription.cancelled': 'customer', 'ai.cap_warning': 'customer', 'ai.cap_reached': 'customer',
  'bank.not_connected': 'customer', 'plan.limit_reached': 'customer', 'autopilot.first_win': 'customer',
  'lead.created': 'lead', 'lead.cold_created': 'lead', 'lead.scored_hot': 'lead', 'lead.replied': 'lead',
  // referral.signed_up is sent for the partner (their link worked), so it ends partner onboarding.
  'partner.approved': 'partner', 'referral.signed_up': 'partner',
};

/**
 * Phase 40.9 B — consumes the growth event bus: logs the event, keeps the
 * contact (and its CASL consent) up to date, exits journeys whose goal was
 * met, then enrols the contact in journeys the event triggers.
 */
@Processor(GROWTH_EVENTS_QUEUE)
export class GrowthEventsProcessor extends WorkerHost {
  private readonly logger = new Logger(GrowthEventsProcessor.name);

  constructor(
    @InjectRepository(GrowthEvent) private readonly eventRepo: Repository<GrowthEvent>,
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    private readonly hubspot: HubSpotClient,
    private readonly contacts: ContactsService,
    private readonly journeys: JourneysService,
  ) {
    super();
  }

  async process(job: Job<GrowthJob>): Promise<void> {
    const { type, payload } = job.data;
    const email = payload.email?.toLowerCase().trim() || null;
    if (job.attemptsMade === 0) {
      await this.eventRepo.save(this.eventRepo.create({ type, email, payload: payload as Record<string, unknown> }));
    }
    if (!email || !email.includes('@')) return;

    const contact = await this.contacts.upsert({
      email,
      first_name: (payload.first_name as string) ?? null,
      last_name: (payload.last_name as string) ?? null,
      company: (payload.company as string) ?? null,
      timezone: (payload.timezone as string) ?? null,
      kind: KIND_BY_EVENT[type],
      lead_id: payload.lead_id ?? null,
      business_id: payload.business_id ?? null,
      partner_id: payload.partner_id ?? null,
    });

    // A source that knows better can override: express (ticked a box) or none (no consent recorded).
    const consent: ConsentType | undefined = payload.consent === 'express' ? 'express'
      : payload.consent === 'none' ? undefined
        : payload.consent === 'implied_inquiry' ? 'implied_inquiry'
          : CONSENT_BY_EVENT[type];
    let current = contact;
    if (consent) current = await this.contacts.grantConsent(email, consent, (payload.consent_source as string) || type);
    if (type === 'contact.unsubscribed') await this.contacts.markUnsubscribed(email);

    // First touch (source + UTM) for revenue by source; never overwritten.
    if (!contact.attributes?.first_source && (payload.source || payload.utm_source)) {
      await this.contacts.setAttribute(contact.id, 'first_source', {
        source: payload.source ?? null, utm_source: payload.utm_source ?? null,
        utm_medium: payload.utm_medium ?? null, utm_campaign: payload.utm_campaign ?? null, at: new Date().toISOString(),
      });
    }

    // Leads move on their own: a paying customer converts their lead.
    if (type === 'payment.succeeded') await this.convertLead(email);

    const exited = await this.journeys.applyGoals(current, type);
    const entered = type === 'contact.unsubscribed' ? 0 : await this.journeys.trigger(current, type, { ...payload, email });
    if (exited || entered) this.logger.log(`${type} ${email}: exited ${exited}, entered ${entered}`);
  }

  private async convertLead(email: string): Promise<void> {
    const lead = await this.leadRepo.findOne({ where: { email, deleted_at: IsNull() } });
    if (!lead || lead.status === 'converted') return;
    lead.status = 'converted';
    lead.converted_at = new Date();
    await this.leadRepo.save(lead);
    void this.hubspot.writeBack(lead);
  }
}
