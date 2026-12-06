import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LeadsService, type CreateLeadDto } from '../command-center/leads.service';
import { IntegrationsService } from './integrations.service';
import { HubSpotClient, type HubSpotContact } from './hubspot.client';
import { ApolloClient, titleIsRelevant } from './apollo.client';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Body accepted by the inbound webhook (any form tool can map to this). */
export interface InboundLead {
  email?: string;
  first_name?: string; last_name?: string; name?: string;
  company?: string; title?: string; phone?: string; message?: string;
  source?: string; utm_source?: string; utm_medium?: string; utm_campaign?: string;
  /** true only when the person ticked a box agreeing to marketing email. */
  marketing_consent?: boolean | string;
  timezone?: string;
}

/**
 * Phase 40.9 C — where leads come from: the inbound webhook, HubSpot
 * (import + opt-in write-back) and small CASL-limited Apollo cold imports.
 * Everything goes through LeadsService, so dedupe, UTM, enrichment,
 * scoring and journeys are the same for every source.
 */
@Injectable()
export class LeadSourcesService {
  private readonly logger = new Logger(LeadSourcesService.name);

  constructor(
    private readonly leads: LeadsService,
    private readonly integrations: IntegrationsService,
    private readonly hubspot: HubSpotClient,
    private readonly apollo: ApolloClient,
    private readonly dataSource: DataSource,
  ) {}

  /* ── Inbound webhook ─────────────────────────────────────────────── */

  async inbound(body: InboundLead) {
    const email = String(body.email ?? '').toLowerCase().trim();
    if (!EMAIL.test(email) || email.length > 255) throw new BadRequestException('A valid email is required.');
    const [first, ...rest] = String(body.name ?? '').trim().split(/\s+/);
    const clip = (v: unknown, n: number) => (v == null || v === '' ? undefined : String(v).slice(0, n));
    const express = body.marketing_consent === true || body.marketing_consent === 'true' || body.marketing_consent === 'yes';
    const source = `webhook${body.source ? `:${String(body.source).slice(0, 60)}` : ''}`;
    const lead = await this.leads.upsert({
      email,
      first_name: clip(body.first_name, 100) ?? clip(first, 100) ?? '',
      last_name: clip(body.last_name, 100) ?? clip(rest.join(' '), 100) ?? '',
      company: clip(body.company, 255), title: clip(body.title, 100), phone: clip(body.phone, 50),
      notes: clip(body.message, 2000), source, type: 'inbound',
      utm_source: clip(body.utm_source, 100), utm_medium: clip(body.utm_medium, 100), utm_campaign: clip(body.utm_campaign, 100),
      consent: express ? 'express' : 'implied_inquiry',
      consent_source: express ? `${source}: ticked marketing consent` : `${source}: inquiry`,
      timezone: clip(body.timezone, 64),
    });
    return { id: lead.id, status: lead.status };
  }

  /* ── HubSpot ────────────────────────────────────────────────────── */

  /** CASL basis from HubSpot: recorded consent = express; form/online source = inquiry; otherwise none. */
  static hubspotConsent(c: HubSpotContact): CreateLeadDto['consent'] {
    const basis = (c.properties.hs_legal_basis ?? '').toLowerCase();
    if (basis.includes('freely given consent')) return 'express';
    const src = (c.properties.hs_analytics_source ?? '').toUpperCase();
    if (!src || src === 'OFFLINE') return 'none';
    return 'implied_inquiry';
  }

  /** Import contacts created in HubSpot since the last sync (toggle on the Integrations page). */
  async syncHubSpot(): Promise<{ imported: number; skipped: number }> {
    if (!(await this.integrations.flag('hubspot_sync')) || !(await this.integrations.get('hubspot_token'))) return { imported: 0, skipped: 0 };
    const cursor = await this.integrations.getState('hubspot_last_created');
    let since = cursor ? new Date(cursor) : new Date(Date.now() - 24 * 3_600_000); // first run: last 24h only
    let imported = 0; let skipped = 0; let after: string | undefined; let pages = 0;
    do {
      const page = await this.hubspot.contactsCreatedSince(since, after);
      for (const c of page.results) {
        const p = c.properties;
        const email = (p.email ?? '').toLowerCase().trim();
        if (!EMAIL.test(email)) { skipped++; continue; }
        const consent = LeadSourcesService.hubspotConsent(c);
        await this.leads.upsert({
          email, first_name: p.firstname ?? '', last_name: p.lastname ?? '', company: p.company ?? undefined,
          title: p.jobtitle ?? undefined, phone: p.phone ?? undefined, type: 'inbound',
          source: `hubspot${p.hs_analytics_source ? `:${p.hs_analytics_source.toLowerCase()}` : ''}`,
          utm_source: p.hs_analytics_source_data_1 ?? undefined, hubspot_id: c.id,
          consent, consent_source: `hubspot (${p.hs_legal_basis || p.hs_analytics_source || 'no basis recorded'})`,
        });
        imported++;
        if (p.createdate) since = new Date(Math.max(since.getTime(), new Date(p.createdate).getTime()));
      }
      after = page.next;
      pages++;
    } while (after && pages < 10);
    await this.integrations.setState('hubspot_last_created', since.toISOString());
    if (imported) this.logger.log(`HubSpot sync: ${imported} imported, ${skipped} skipped`);
    return { imported, skipped };
  }

  /* ── Apollo cold import (CASL-limited) ──────────────────────────── */

  /**
   * Find up to 25 people in relevant roles and reveal their work email
   * (uses Apollo credits). They become cold leads; only titles matching
   * the allowed roles ever get the one cold intro, within the cold daily cap.
   */
  async apolloImport(q: { titles?: string[]; locations?: string[]; sizes?: string[]; limit?: number }) {
    const allowed = await this.integrations.get('cold_titles');
    const titles = (q.titles?.length ? q.titles : (allowed ?? '').split(',')).map((t) => t.trim()).filter(Boolean).slice(0, 20);
    const limit = Math.min(25, Math.max(1, Number(q.limit) || 10));
    const people = await this.apollo.search({
      titles, locations: (q.locations ?? ['Canada']).slice(0, 10), sizes: (q.sizes ?? ['1,10', '11,50']).slice(0, 6), perPage: limit,
    });
    let imported = 0; let skipped = 0; const reasons: Record<string, number> = {};
    const skip = (why: string) => { skipped++; reasons[why] = (reasons[why] ?? 0) + 1; };
    for (const p of people.slice(0, limit)) {
      if (!titleIsRelevant(p.title, allowed)) { skip('role not relevant'); continue; }
      const full = p.email && !p.email.includes('not_unlocked') ? p : p.id ? await this.apollo.matchById(p.id).catch(() => null) : null;
      const email = full?.email?.toLowerCase().trim();
      if (!email || !EMAIL.test(email) || email.includes('not_unlocked')) { skip('no work email'); continue; }
      if (full?.email_status && !['verified', 'likely to engage'].includes(full.email_status)) { skip('email not verified'); continue; }
      const existing = await this.dataSource.query(`SELECT 1 FROM contacts WHERE email = $1 LIMIT 1`, [email]);
      if (existing.length) { skip('already a contact'); continue; }
      await this.leads.upsert({
        email, first_name: full?.first_name ?? p.first_name ?? '', last_name: full?.last_name ?? p.last_name ?? '',
        company: full?.organization?.name ?? p.organization?.name, title: full?.title ?? p.title, type: 'cold', source: 'apollo',
        consent_source: 'apollo: published business contact, relevant role',
      });
      imported++;
    }
    return { found: people.length, imported, skipped, reasons };
  }

  /* ── Connection tests ───────────────────────────────────────────── */

  async test(key: string): Promise<{ ok: boolean; message: string }> {
    try {
      if (key === 'hubspot_token') { await this.hubspot.accountInfo(); return { ok: true, message: 'Connected to HubSpot.' }; }
      if (key === 'apollo_api_key') { await this.apollo.health(); return { ok: true, message: 'Connected to Apollo.' }; }
      return { ok: true, message: 'Saved.' };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  /* ── Revenue by source ──────────────────────────────────────────── */

  /** Leads, conversions and monthly revenue by first-touch source. */
  async sources() {
    const leads = await this.dataSource.query(
      `SELECT COALESCE(NULLIF(split_part(source, ':', 1), ''), 'unknown') AS source,
              COUNT(*)::int AS leads,
              COUNT(*) FILTER (WHERE status = 'converted')::int AS converted,
              COUNT(*) FILTER (WHERE created_at >= now() - INTERVAL '30 days')::int AS last_30_days
         FROM leads WHERE deleted_at IS NULL GROUP BY 1 ORDER BY leads DESC`,
    );
    const revenue = await this.dataSource.query(
      `SELECT COALESCE(NULLIF(split_part(COALESCE(c.attributes->'first_source'->>'source', l.source, 'direct'), ':', 1), ''), 'direct') AS source,
              COUNT(DISTINCT s.business_id)::int AS customers,
              COALESCE(SUM(s.monthly_amount_cents), 0)::int AS mrr_cents
         FROM subscriptions s
         LEFT JOIN contacts c ON c.email = lower(s.customer_email)
         LEFT JOIN leads l ON l.email = lower(s.customer_email) AND l.deleted_at IS NULL
        WHERE s.status IN ('active', 'past_due') AND s.is_comp = false
        GROUP BY 1 ORDER BY mrr_cents DESC`,
    );
    const utm = await this.dataSource.query(
      `SELECT COALESCE(l.utm_source, '(none)') AS utm_source, COALESCE(l.utm_campaign, '(none)') AS utm_campaign,
              COUNT(*)::int AS leads, COUNT(*) FILTER (WHERE l.status = 'converted')::int AS converted
         FROM leads l WHERE l.deleted_at IS NULL AND l.utm_source IS NOT NULL
        GROUP BY 1, 2 ORDER BY leads DESC LIMIT 20`,
    );
    return { leads, revenue, utm };
  }
}
