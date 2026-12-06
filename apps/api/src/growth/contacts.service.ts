import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CONSENT_RANK, Contact, type ConsentType } from './contact.entity';

const DAY = 86_400_000;
/** CASL implied-consent windows. */
export const IMPLIED_INQUIRY_DAYS = 183; // 6 months
export const IMPLIED_PURCHASE_DAYS = 730; // 2 years

const FREE_MAIL = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.ca', 'hotmail.com', 'hotmail.ca', 'outlook.com', 'live.com', 'live.ca',
  'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'msn.com', 'shaw.ca', 'rogers.com', 'sympatico.ca', 'bell.net',
]);

/** Company domain from an email (null for free mail providers). */
export function companyDomain(email: string): string | null {
  const d = email.split('@')[1]?.toLowerCase().trim();
  if (!d || FREE_MAIL.has(d)) return null;
  return d;
}

export function consentExpiry(type: ConsentType, at: Date): Date | null {
  if (type === 'implied_inquiry') return new Date(at.getTime() + IMPLIED_INQUIRY_DAYS * DAY);
  if (type === 'implied_purchase') return new Date(at.getTime() + IMPLIED_PURCHASE_DAYS * DAY);
  return null;
}

/** Effective consent right now (expired implied consent counts as none). */
export function effectiveConsent(c: Pick<Contact, 'consent_type' | 'consent_expires_at'>, now = new Date()): ConsentType {
  if ((c.consent_type === 'implied_inquiry' || c.consent_type === 'implied_purchase') && c.consent_expires_at && c.consent_expires_at < now) return 'none';
  return c.consent_type;
}

/** Why a marketing email can't go to this contact, or null when it can. */
export function marketingBlock(c: Contact, kind: 'marketing' | 'cold', now = new Date()): string | null {
  if (c.unsubscribed_at) return 'unsubscribed';
  if (c.bounced_at) return 'bounced';
  if (c.complained_at) return 'complained';
  const consent = effectiveConsent(c, now);
  if (kind === 'cold') return consent === 'cold' ? null : 'cold outreach is only for cold contacts';
  if (consent === 'none' || consent === 'cold') return c.consent_type === consent ? 'no consent' : 'implied consent expired';
  return null;
}

export interface ContactInput {
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  company?: string | null;
  timezone?: string | null;
  kind?: Contact['kind'];
  lead_id?: string | null;
  business_id?: string | null;
  partner_id?: string | null;
}

@Injectable()
export class ContactsService {
  constructor(@InjectRepository(Contact) private readonly repo: Repository<Contact>) {}

  findByEmail(email: string): Promise<Contact | null> {
    return this.repo.findOne({ where: { email: email.toLowerCase().trim() } });
  }

  findById(id: string): Promise<Contact | null> {
    return this.repo.findOne({ where: { id } });
  }

  /** Create or fill in a contact. Never blanks existing values. Customer beats lead beats other. */
  async upsert(input: ContactInput): Promise<Contact> {
    const email = input.email.toLowerCase().trim();
    let c = await this.repo.findOne({ where: { email } });
    if (!c) {
      c = this.repo.create({ email, company_domain: companyDomain(email), tags: [], attributes: {}, consent_type: 'none' });
    }
    if (input.first_name && !c.first_name) c.first_name = input.first_name.slice(0, 100);
    if (input.last_name && !c.last_name) c.last_name = input.last_name.slice(0, 100);
    if (input.company && !c.company) c.company = input.company.slice(0, 255);
    if (input.timezone) c.timezone = input.timezone;
    if (input.lead_id) c.lead_id = input.lead_id;
    if (input.business_id) c.business_id = input.business_id;
    if (input.partner_id) c.partner_id = input.partner_id;
    const rank = { other: 0, lead: 1, partner: 2, customer: 3 } as const;
    if (input.kind && rank[input.kind] >= rank[c.kind ?? 'other']) c.kind = input.kind;
    return this.repo.save(c);
  }

  /**
   * Record consent. Keeps the strongest valid consent; renews implied
   * consent windows (a new purchase restarts the 2 years).
   */
  async grantConsent(email: string, type: ConsentType, source: string, at = new Date()): Promise<Contact> {
    const c = await this.upsert({ email });
    const current = effectiveConsent(c, at);
    const stronger = CONSENT_RANK[type] > CONSENT_RANK[current];
    const renew = type === current && consentExpiry(type, at);
    if (stronger || renew) {
      c.consent_type = type;
      c.consent_source = source.slice(0, 120);
      c.consent_at = at;
      c.consent_expires_at = consentExpiry(type, at);
      // Fresh express consent after an unsubscribe re-opts them in.
      if (type === 'express') c.unsubscribed_at = null;
      await this.repo.save(c);
    }
    return c;
  }

  async markUnsubscribed(email: string, at = new Date()): Promise<void> {
    const c = await this.upsert({ email });
    c.unsubscribed_at = c.unsubscribed_at ?? at;
    await this.repo.save(c);
  }

  async markBounced(email: string, complained = false): Promise<void> {
    const c = await this.findByEmail(email);
    if (!c) return;
    if (complained) c.complained_at = c.complained_at ?? new Date();
    else c.bounced_at = c.bounced_at ?? new Date();
    await this.repo.save(c);
  }

  async touchMarketing(id: string, at = new Date()): Promise<void> {
    await this.repo.update(id, { last_marketing_at: at });
  }

  async tag(id: string, add: string[] = [], remove: string[] = []): Promise<void> {
    const c = await this.findById(id);
    if (!c) return;
    const set = new Set(c.tags ?? []);
    add.forEach((t) => set.add(t));
    remove.forEach((t) => set.delete(t));
    c.tags = [...set];
    await this.repo.save(c);
  }

  async setAttribute(id: string, key: string, value: unknown): Promise<void> {
    const c = await this.findById(id);
    if (!c) return;
    c.attributes = { ...(c.attributes ?? {}), [key]: value };
    await this.repo.save(c);
  }

  /** Paged list for the admin console. */
  async list(q: string | undefined, limit: number, offset: number) {
    const qb = this.repo.createQueryBuilder('c').orderBy('c.updated_at', 'DESC').take(limit).skip(offset);
    if (q) qb.where('c.email ILIKE :q OR c.company ILIKE :q OR c.first_name ILIKE :q', { q: `%${q}%` });
    const [rows, total] = await qb.getManyAndCount();
    return { rows: rows.map((c) => ({ ...c, consent_effective: effectiveConsent(c) })), total };
  }
}
