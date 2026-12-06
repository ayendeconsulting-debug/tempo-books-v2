import { Injectable, Logger } from '@nestjs/common';
import { IntegrationsService } from './integrations.service';

export interface HubSpotContact {
  id: string;
  properties: Record<string, string | null | undefined>;
}

const LEAD_STATUS: Record<string, string> = {
  new: 'NEW', contacted: 'CONNECTED', nurturing: 'IN_PROGRESS', converted: 'CONNECTED', lost: 'UNQUALIFIED',
};

/** Phase 40.9 C — minimal HubSpot CRM client (private app token from Integrations). */
@Injectable()
export class HubSpotClient {
  private readonly logger = new Logger(HubSpotClient.name);
  constructor(private readonly integrations: IntegrationsService) {}

  private async call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const token = await this.integrations.get('hubspot_token');
    if (!token) throw new Error('HubSpot is not connected');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15_000);
    try {
      const res = await fetch(`https://api.hubapi.com${path}`, {
        method: init.method ?? 'GET',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`HubSpot HTTP ${res.status}`);
      return (await res.json()) as T;
    } finally {
      clearTimeout(t);
    }
  }

  /** Connection test. */
  async accountInfo(): Promise<{ portalId?: number }> {
    return this.call('/account-info/v3/details');
  }

  /** Contacts created after `since` (oldest first, up to 100 per page). */
  async contactsCreatedSince(since: Date, after?: string): Promise<{ results: HubSpotContact[]; next?: string }> {
    const r = await this.call<{ results: HubSpotContact[]; paging?: { next?: { after?: string } } }>('/crm/v3/objects/contacts/search', {
      method: 'POST',
      body: {
        filterGroups: [{ filters: [{ propertyName: 'createdate', operator: 'GT', value: String(since.getTime()) }] }],
        sorts: [{ propertyName: 'createdate', direction: 'ASCENDING' }],
        properties: ['email', 'firstname', 'lastname', 'company', 'jobtitle', 'phone', 'createdate', 'hs_analytics_source',
          'hs_analytics_source_data_1', 'hs_legal_basis', 'lifecyclestage'],
        limit: 100,
        ...(after ? { after } : {}),
      },
    });
    return { results: r.results ?? [], next: r.paging?.next?.after };
  }

  /** Opt-in write-back: upsert the contact by email with Tempo's lead status and score. */
  async writeBack(lead: { email: string; status: string; score?: number | null; first_name?: string; last_name?: string; company?: string | null }): Promise<void> {
    if (!(await this.integrations.flag('hubspot_writeback'))) return;
    if (!(await this.integrations.get('hubspot_token'))) return;
    const properties: Record<string, string> = { email: lead.email, hs_lead_status: LEAD_STATUS[lead.status] ?? 'NEW' };
    if (lead.status === 'converted') properties.lifecyclestage = 'customer';
    if (lead.first_name) properties.firstname = lead.first_name;
    if (lead.last_name) properties.lastname = lead.last_name;
    if (lead.company) properties.company = lead.company;
    try {
      await this.call('/crm/v3/objects/contacts/batch/upsert', {
        method: 'POST',
        body: { inputs: [{ idProperty: 'email', id: lead.email, properties }] },
      });
    } catch (err) {
      this.logger.warn(`HubSpot write-back failed for a lead: ${(err as Error).message}`);
    }
  }
}
