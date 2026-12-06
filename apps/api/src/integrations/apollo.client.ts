import { Injectable } from '@nestjs/common';
import { IntegrationsService } from './integrations.service';

export interface ApolloPerson {
  id?: string;
  first_name?: string;
  last_name?: string;
  title?: string;
  email?: string | null;
  email_status?: string | null;
  linkedin_url?: string;
  city?: string;
  state?: string;
  country?: string;
  organization?: { name?: string; estimated_num_employees?: number; industry?: string; primary_domain?: string; website_url?: string };
}

/** Phase 40.9 C — Apollo client (key from Integrations, env fallback). */
@Injectable()
export class ApolloClient {
  constructor(private readonly integrations: IntegrationsService) {}

  async configured(): Promise<boolean> {
    return !!(await this.integrations.get('apollo_api_key'));
  }

  async call<T>(path: string, body: unknown): Promise<T> {
    const key = await this.integrations.get('apollo_api_key');
    if (!key) throw new Error('Apollo is not connected');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15_000);
    try {
      const res = await fetch(`https://api.apollo.io${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', 'x-api-key': key },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`Apollo HTTP ${res.status}`);
      return (await res.json()) as T;
    } finally {
      clearTimeout(t);
    }
  }

  /** Connection test (no credits used). */
  async health(): Promise<boolean> {
    const key = await this.integrations.get('apollo_api_key');
    if (!key) throw new Error('Apollo is not connected');
    const res = await fetch('https://api.apollo.io/v1/auth/health', { headers: { 'x-api-key': key, 'Cache-Control': 'no-cache' } });
    if (!res.ok) throw new Error(`Apollo HTTP ${res.status}`);
    const body = (await res.json().catch(() => ({}))) as { is_logged_in?: boolean };
    if (body.is_logged_in === false) throw new Error('Apollo rejected the key');
    return true;
  }

  /** Enrich one person by email (no personal emails revealed). */
  async match(email: string): Promise<ApolloPerson | null> {
    const r = await this.call<{ person?: ApolloPerson }>('/api/v1/people/match', { email, reveal_personal_emails: false });
    return r.person ?? null;
  }

  /** Reveal a work email for a person found by search (uses Apollo credits). */
  async matchById(id: string): Promise<ApolloPerson | null> {
    const r = await this.call<{ person?: ApolloPerson }>('/api/v1/people/match', { id, reveal_personal_emails: false });
    return r.person ?? null;
  }

  /** People search (no emails; each result must be revealed). */
  async search(q: { titles: string[]; locations: string[]; sizes: string[]; perPage: number }): Promise<ApolloPerson[]> {
    const r = await this.call<{ people?: ApolloPerson[] }>('/api/v1/mixed_people/search', {
      person_titles: q.titles, person_locations: q.locations, organization_num_employees_ranges: q.sizes,
      page: 1, per_page: q.perPage,
    });
    return r.people ?? [];
  }
}

/** CASL relevance: does a job title match one of the allowed roles? */
export function titleIsRelevant(title: string | null | undefined, allowedCsv: string | null): boolean {
  if (!title) return false;
  const t = title.toLowerCase();
  return (allowedCsv ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).some((role) => new RegExp(`\\b${role.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t));
}
