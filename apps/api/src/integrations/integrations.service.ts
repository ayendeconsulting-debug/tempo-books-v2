import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { IntegrationSetting } from './integration-setting.entity';
import { openSecret, sealSecret } from './secret-box';

export interface IntegrationDef {
  key: string;
  label: string;
  group: 'Resend' | 'Inbound leads' | 'HubSpot' | 'Apollo';
  kind: 'secret' | 'toggle' | 'number' | 'text';
  help: string;
  /** Railway env var used when nothing is saved here. */
  env?: string;
  /** Inbound webhook secret is generated here, not pasted. */
  generated?: boolean;
  default?: string;
}

/** Everything the Integrations page can hold. Secrets are pasted by Ade, never by Claude. */
export const INTEGRATIONS: IntegrationDef[] = [
  { key: 'resend_webhook_secret', label: 'Resend webhook signing secret', group: 'Resend', kind: 'secret', env: 'RESEND_WEBHOOK_SECRET',
    help: 'Resend > Webhooks > your endpoint > Signing secret (starts with whsec_). Turns on opens, clicks and bounces.' },
  { key: 'inbound_webhook_secret', label: 'Inbound lead webhook secret', group: 'Inbound leads', kind: 'secret', generated: true,
    help: 'Generated here. Send it as the X-Tempo-Secret header when posting leads to /public/leads/inbound.' },
  { key: 'hubspot_token', label: 'HubSpot private app token', group: 'HubSpot', kind: 'secret', env: 'HUBSPOT_TOKEN',
    help: 'HubSpot > Settings > Integrations > Private apps. Scopes: crm.objects.contacts.read (and .write for write-back).' },
  { key: 'hubspot_sync', label: 'Import new HubSpot contacts as leads', group: 'HubSpot', kind: 'toggle', default: 'false',
    help: 'Every 15 minutes. Contacts without a recorded consent basis are imported without marketing consent.' },
  { key: 'hubspot_writeback', label: 'Write lead status back to HubSpot', group: 'HubSpot', kind: 'toggle', default: 'false',
    help: 'Off by default. When on, status, score and customer conversions update the HubSpot contact.' },
  { key: 'apollo_api_key', label: 'Apollo API key', group: 'Apollo', kind: 'secret', env: 'APOLLO_API_KEY',
    help: 'Apollo > Settings > Integrations > API. Used to enrich leads and for small cold-lead imports.' },
  { key: 'cold_titles', label: 'Relevant roles for cold outreach', group: 'Apollo', kind: 'text',
    default: 'owner, founder, co-founder, president, ceo, principal, managing director, partner, bookkeeper, accountant, controller, cfo, finance director, office manager',
    help: 'CASL: cold email only goes to people whose title matches one of these (comma separated). Others are kept but never emailed.' },
  { key: 'cold_daily_cap', label: 'Cold emails per day (max)', group: 'Apollo', kind: 'number', default: '20',
    help: 'Low volume on purpose. Cold outreach also needs a published business address, sender ID and one-click unsubscribe, which every cold email has.' },
];

const DEF = new Map(INTEGRATIONS.map((d) => [d.key, d]));

/** Phase 40.9 C — encrypted integration settings with Railway env fallback. */
@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger(IntegrationsService.name);
  private cache = new Map<string, { at: number; value: string | null }>();

  constructor(@InjectRepository(IntegrationSetting) private readonly repo: Repository<IntegrationSetting>) {}

  private def(key: string): IntegrationDef {
    const d = DEF.get(key);
    if (!d) throw new BadRequestException('Unknown integration setting.');
    return d;
  }

  /** Value for internal use (decrypted). Saved value wins over the env var. Cached 30s. */
  async get(key: string): Promise<string | null> {
    const hit = this.cache.get(key);
    if (hit && hit.at > Date.now() - 30_000) return hit.value;
    const d = this.def(key);
    let value: string | null = null;
    try {
      const row = await this.repo.findOne({ where: { key } });
      if (row?.value_encrypted) value = openSecret(row.value_encrypted);
      else if (row?.value_plain != null) value = row.value_plain;
    } catch (err) {
      this.logger.error(`Could not read ${key}: ${(err as Error).message}`);
    }
    if (value == null && d.env) value = process.env[d.env] || null;
    if (value == null && d.default != null) value = d.default;
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }

  async flag(key: string): Promise<boolean> {
    return (await this.get(key)) === 'true';
  }

  async number(key: string, fallback: number): Promise<number> {
    const n = Number(await this.get(key));
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  /** Admin view: never includes secret values. */
  async list() {
    const rows = await this.repo.find();
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return INTEGRATIONS.map((d) => {
      const r = byKey.get(d.key);
      const saved = d.kind === 'secret' ? !!r?.value_encrypted : r?.value_plain != null;
      const fromEnv = !saved && !!d.env && !!process.env[d.env];
      return {
        ...d,
        configured: saved || fromEnv,
        source: saved ? 'admin' : fromEnv ? 'env' : null,
        last4: d.kind === 'secret' ? (saved ? r?.last4 ?? null : null) : null,
        value: d.kind === 'secret' ? null : (r?.value_plain ?? d.default ?? null),
        updated_at: r?.updated_at ?? null,
        updated_by: r?.updated_by ?? null,
      };
    });
  }

  async set(key: string, value: string | boolean | number | null, actor?: string): Promise<void> {
    const d = this.def(key);
    let row = (await this.repo.findOne({ where: { key } })) ?? this.repo.create({ key });
    if (value === null || value === '') {
      row.value_encrypted = null; row.last4 = null; row.value_plain = null;
    } else if (d.kind === 'secret') {
      const v = String(value).trim();
      if (v.length < 8 || v.length > 4000) throw new BadRequestException('That does not look like a valid key.');
      row.value_encrypted = sealSecret(v);
      row.last4 = v.slice(-4);
    } else if (d.kind === 'toggle') {
      row.value_plain = value === true || value === 'true' ? 'true' : 'false';
    } else if (d.kind === 'number') {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0 || n > 10_000) throw new BadRequestException('Enter a number between 0 and 10000.');
      row.value_plain = String(Math.round(n));
    } else {
      row.value_plain = String(value).slice(0, 2000);
    }
    row.updated_by = actor ?? null;
    await this.repo.save(row);
    this.cache.delete(key);
  }

  /** Generate a new random secret (inbound webhook). Returned once so Ade can copy it into his form tool. */
  async generate(key: string, actor?: string): Promise<{ secret: string }> {
    const d = this.def(key);
    if (!d.generated) throw new BadRequestException('This key is pasted, not generated.');
    const secret = `tps_${randomBytes(24).toString('base64url')}`;
    await this.set(key, secret, actor);
    return { secret };
  }

  /** Non-secret internal state (sync cursors). Stored as plain text under an internal key. */
  async getState(key: string): Promise<string | null> {
    const row = await this.repo.findOne({ where: { key: `state:${key}` } });
    return row?.value_plain ?? null;
  }

  async setState(key: string, value: string): Promise<void> {
    await this.repo.save(this.repo.create({ key: `state:${key}`, value_plain: value }));
  }
}
