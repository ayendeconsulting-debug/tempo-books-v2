import { openSecret, safeEqual, sealSecret } from './secret-box';
import { titleIsRelevant } from './apollo.client';
import { IntegrationsService } from './integrations.service';
import { LeadSourcesService } from './lead-sources.service';

const KEY = 'a'.repeat(64);

class FakeRepo {
  rows = new Map<string, any>();
  async findOne({ where: { key } }: any) { return this.rows.get(key) ?? null; }
  async find() { return [...this.rows.values()]; }
  create(v: any) { return { ...v }; }
  async save(v: any) { this.rows.set(v.key, { ...v, updated_at: new Date() }); return v; }
}

describe('secret box', () => {
  const saved = process.env.ENCRYPTION_KEY;
  beforeAll(() => { process.env.ENCRYPTION_KEY = KEY; });
  afterAll(() => { process.env.ENCRYPTION_KEY = saved; });

  it('round-trips and never stores the plain value', () => {
    const sealed = sealSecret('pat-na1-secret-value');
    expect(sealed).not.toContain('secret');
    expect(openSecret(sealed)).toBe('pat-na1-secret-value');
  });
  it('detects tampering', () => {
    const s = sealSecret('abcdefgh').split(':');
    s[3] = Buffer.from('zzzzzzzz').toString('base64');
    expect(() => openSecret(s.join(':'))).toThrow();
  });
  it('compares in constant time', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('IntegrationsService', () => {
  beforeAll(() => { process.env.ENCRYPTION_KEY = KEY; });

  it('stores secrets encrypted, lists only the last 4, and reads them back', async () => {
    const repo = new FakeRepo();
    const svc = new IntegrationsService(repo as any);
    await svc.set('hubspot_token', 'pat-na1-1234567890abcd', 'admin');
    expect(repo.rows.get('hubspot_token').value_encrypted).not.toContain('1234567890');
    const row = (await svc.list()).find((r) => r.key === 'hubspot_token')!;
    expect(row).toMatchObject({ configured: true, source: 'admin', last4: 'abcd', value: null });
    expect(JSON.stringify(await svc.list())).not.toContain('1234567890');
    expect(await svc.get('hubspot_token')).toBe('pat-na1-1234567890abcd');
  });

  it('falls back to the env var, then the default', async () => {
    const svc = new IntegrationsService(new FakeRepo() as any);
    process.env.APOLLO_API_KEY = 'env-apollo-key';
    expect(await svc.get('apollo_api_key')).toBe('env-apollo-key');
    delete process.env.APOLLO_API_KEY;
    expect(await svc.number('cold_daily_cap', 0)).toBe(20);
    expect(await svc.flag('hubspot_writeback')).toBe(false);
  });

  it('generates the inbound secret but refuses to generate pasted keys', async () => {
    const svc = new IntegrationsService(new FakeRepo() as any);
    const { secret } = await svc.generate('inbound_webhook_secret');
    expect(secret).toMatch(/^tps_/);
    await expect(svc.generate('hubspot_token')).rejects.toThrow();
  });
});

describe('CASL helpers', () => {
  const roles = 'owner, founder, ceo, bookkeeper, cfo';
  it('only relevant roles get cold email', () => {
    expect(titleIsRelevant('Owner & Operator', roles)).toBe(true);
    expect(titleIsRelevant('Co-Founder and CEO', roles)).toBe(true);
    expect(titleIsRelevant('Software Engineer', roles)).toBe(false);
    expect(titleIsRelevant('Bookkeeper', roles)).toBe(true);
    expect(titleIsRelevant(null, roles)).toBe(false);
  });
  it('maps HubSpot consent', () => {
    const c = (p: Record<string, string>) => ({ id: '1', properties: p });
    expect(LeadSourcesService.hubspotConsent(c({ hs_legal_basis: 'Freely given consent from contact' }))).toBe('express');
    expect(LeadSourcesService.hubspotConsent(c({ hs_analytics_source: 'ORGANIC_SEARCH' }))).toBe('implied_inquiry');
    expect(LeadSourcesService.hubspotConsent(c({ hs_analytics_source: 'OFFLINE' }))).toBe('none');
  });
});

describe('inbound webhook', () => {
  it('creates a lead with UTM and consent, and rejects bad emails', async () => {
    const upsert = jest.fn(async (d: any) => ({ id: 'l1', status: 'new', ...d }));
    const svc = new LeadSourcesService({ upsert } as any, {} as any, {} as any, {} as any, {} as any);
    await svc.inbound({ email: ' Pat@Acme.ca ', name: 'Pat Lee', company: 'Acme', utm_source: 'google', marketing_consent: true, source: 'website' });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      email: 'pat@acme.ca', first_name: 'Pat', last_name: 'Lee', utm_source: 'google', consent: 'express', source: 'webhook:website', type: 'inbound',
    }));
    await svc.inbound({ email: 'sam@b.co' });
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({ consent: 'implied_inquiry' }));
    await expect(svc.inbound({ email: 'nope' })).rejects.toThrow();
  });
});
