import { companyDomain, consentExpiry, effectiveConsent, marketingBlock } from './contacts.service';
import { GrowthGateService, localTime, nextWindow } from './growth-gate.service';
import { matchesFilter, resolveGoto, JourneysService } from './journeys.service';
import { nextRun, splitForTest } from '../command-center/campaigns.service';
import type { Contact } from './contact.entity';
import type { Journey, JourneyStep } from './journey.entity';
import type { JourneyEnrollment } from './journey-enrollment.entity';

const DAY = 86_400_000;
const contact = (over: Partial<Contact> = {}): Contact => ({
  id: 'c1', email: 'pat@acme.ca', first_name: 'Pat', timezone: 'America/Toronto', kind: 'customer',
  consent_type: 'express', consent_expires_at: null, unsubscribed_at: null, bounced_at: null, complained_at: null,
  tags: [], attributes: {}, last_marketing_at: null, business_id: 'b1', lead_id: null,
  ...over,
} as Contact);

describe('CASL consent', () => {
  it('implied inquiry lasts 6 months, purchase 2 years, express forever', () => {
    const at = new Date('2026-01-01T00:00:00Z');
    expect(Math.round((consentExpiry('implied_inquiry', at)!.getTime() - at.getTime()) / DAY)).toBe(183);
    expect(Math.round((consentExpiry('implied_purchase', at)!.getTime() - at.getTime()) / DAY)).toBe(730);
    expect(consentExpiry('express', at)).toBeNull();
  });

  it('expired implied consent counts as none and blocks marketing', () => {
    const c = contact({ consent_type: 'implied_inquiry', consent_expires_at: new Date(Date.now() - 1000) });
    expect(effectiveConsent(c)).toBe('none');
    expect(marketingBlock(c, 'marketing')).toBe('implied consent expired');
  });

  it('unsubscribed, bounced and complained always block', () => {
    expect(marketingBlock(contact({ unsubscribed_at: new Date() }), 'marketing')).toBe('unsubscribed');
    expect(marketingBlock(contact({ bounced_at: new Date() }), 'marketing')).toBe('bounced');
    expect(marketingBlock(contact({ complained_at: new Date() }), 'marketing')).toBe('complained');
  });

  it('cold contacts only get cold outreach, consented contacts never get cold', () => {
    expect(marketingBlock(contact({ consent_type: 'cold' }), 'marketing')).toBe('no consent');
    expect(marketingBlock(contact({ consent_type: 'cold' }), 'cold')).toBeNull();
    expect(marketingBlock(contact({ consent_type: 'express' }), 'cold')).toMatch(/only for cold/);
  });

  it('company domain ignores free mail', () => {
    expect(companyDomain('a@Acme.ca')).toBe('acme.ca');
    expect(companyDomain('a@gmail.com')).toBeNull();
  });
});

describe('sending window', () => {
  it('reads local time in the contact time zone', () => {
    expect(localTime(new Date('2026-06-01T12:30:00Z'), 'America/Toronto')).toEqual({ hour: 8, minute: 30 });
    expect(localTime(new Date('2026-06-01T12:30:00Z'), 'America/Vancouver').hour).toBe(5);
  });

  it('waits until the window opens, in their time zone', () => {
    const night = new Date('2026-06-01T03:00:00Z'); // 23:00 Toronto
    const at = nextWindow(night, 'America/Toronto', 8, 21);
    expect(localTime(at, 'America/Toronto')).toEqual({ hour: 8, minute: 0 });
    const day = new Date('2026-06-01T15:00:00Z');
    expect(nextWindow(day, 'America/Toronto', 8, 21)).toBe(day);
  });
});

describe('growth gate', () => {
  const settings = {
    id: 1, paused: false, daily_cap: 500, marketing_gap_days: 3, window_start_hour: 0, window_end_hour: 24,
    default_timezone: 'America/Toronto', large_send_threshold: 250, wait_scale: 1, test_mode: false,
  } as any;
  const gate = (count = 0) => new GrowthGateService({} as any, { count: async () => count } as any);

  it('never blocks transactional email', async () => {
    expect((await gate().check(contact({ unsubscribed_at: new Date() }), 'transactional', new Date(), { ...settings, paused: true })).ok).toBe(true);
  });

  it('stops for suppression, retries for pause, gap and daily cap', async () => {
    const stop = await gate().check(contact({ unsubscribed_at: new Date() }), 'marketing', new Date(), settings);
    expect(stop).toMatchObject({ ok: false, stop: true });
    const paused = await gate().check(contact(), 'marketing', new Date(), { ...settings, paused: true });
    expect(paused).toMatchObject({ ok: false, stop: false, reason: 'paused' });
    const gap = await gate().check(contact({ last_marketing_at: new Date(Date.now() - DAY) }), 'marketing', new Date(), settings);
    expect(gap.ok).toBe(false);
    expect(gap.retryAt!.getTime()).toBeGreaterThan(Date.now() + DAY);
    const cap = await gate(500).check(contact(), 'marketing', new Date(), settings);
    expect(cap).toMatchObject({ ok: false, reason: 'daily cap reached' });
    expect((await gate().check(contact(), 'marketing', new Date(), settings)).ok).toBe(true);
  });
});

describe('journey helpers', () => {
  const steps = [{ id: 'a', type: 'wait', minutes: 1 }, { id: 'b', type: 'tag' }, { id: 'c', type: 'tag' }] as JourneyStep[];
  it('resolves gotos', () => {
    expect(resolveGoto(steps, 0, 'next')).toBe(1);
    expect(resolveGoto(steps, 0, 'exit')).toBe(-1);
    expect(resolveGoto(steps, 0, { step: 'c' })).toBe(2);
    expect(resolveGoto(steps, 0, { step: 'zz' })).toBe(1);
  });
  it('matches trigger filters', () => {
    expect(matchesFilter(null, {})).toBe(true);
    expect(matchesFilter({ plan: 'basic' }, { plan: 'Basic' })).toBe(true);
    expect(matchesFilter({ plan: 'basic' }, { plan: 'pro' })).toBe(false);
    expect(matchesFilter({ segment: ['plan_pro', 'plan_business'] }, { segment: 'plan_pro' })).toBe(true);
  });
});

describe('campaign helpers', () => {
  it('recurring next run', () => {
    const d = new Date('2026-01-31T14:00:00Z');
    expect(nextRun(d, 'weekly')!.toISOString()).toBe('2026-02-07T14:00:00.000Z');
    expect(nextRun(d, 'monthly')!.toISOString()).toBe('2026-02-28T14:00:00.000Z');
    expect(nextRun(d, 'none')).toBeNull();
  });
  it('A/B split keeps everyone exactly once', () => {
    const list = Array.from({ length: 100 }, (_, i) => i);
    const { a, b, rest } = splitForTest(list, 20);
    expect(a.length + b.length).toBe(20);
    expect(new Set([...a, ...b, ...rest]).size).toBe(100);
  });
});

describe('JourneysService.advance', () => {
  let lastProps: any = null;
  function setup(steps: JourneyStep[], opts: { paying?: boolean; gateOk?: boolean; setup?: any } = {}) {
    const saved: JourneyEnrollment[] = [];
    const sends: string[] = [];
    const enrollRepo = { save: async (e: any) => { saved.push({ ...e }); return e; } };
    const svc = new JourneysService(
      {} as any, enrollRepo as any, {} as any, { update: async () => undefined } as any,
      { query: async () => [{ n: opts.paying ? 1 : 0 }] } as any,
      { findById: async () => contact(), touchMarketing: async () => undefined, tag: async () => undefined } as any,
      { settings: async () => ({ wait_scale: 0.001 }), check: async () => (opts.gateOk === false ? { ok: false, stop: true, reason: 'unsubscribed' } : { ok: true }) } as any,
      { appUrl: () => 'https://app', send: async (id: string, _to: string, props: any) => { sends.push(id); lastProps = props; return { status: 'sent' }; } } as any,
      {} as any,
      { progress: async () => opts.setup ?? null } as any,
    );
    const j = { id: 'j1', key: 'checkout_recovery', kind: 'marketing', steps } as Journey;
    const e = { id: 'e1', journey_id: 'j1', contact_id: 'c1', status: 'active', step_index: 0, vars: {} } as unknown as JourneyEnrollment;
    return { svc, j, e, sends, saved };
  }
  const recovery: JourneyStep[] = [
    { id: 'r1', type: 'send', email_id: 'checkout_reminder', props: { step: 1 } },
    { id: 'w1', type: 'wait', minutes: 60 },
    { id: 'c1', type: 'condition', check: { kind: 'is_paying' }, if_true: 'exit', if_false: 'next' },
    { id: 'r2', type: 'send', email_id: 'checkout_reminder', props: { step: 2 } },
  ];

  it('sends, then really waits (scaled), then continues', async () => {
    const { svc, j, e, sends } = setup(recovery);
    await svc.advance(e, j);
    expect(sends).toEqual(['checkout_reminder']);
    expect(e.step_index).toBe(2);
    expect(e.next_run_at!.getTime()).toBeGreaterThan(Date.now());
    expect(e.next_run_at!.getTime()).toBeLessThan(Date.now() + 10_000); // 60 min * 0.001
    await svc.advance(e, j);
    expect(sends).toEqual(['checkout_reminder', 'checkout_reminder']);
    expect(e.status).toBe('completed');
  });

  it('exits on a condition (already paying)', async () => {
    const { svc, j, e, sends } = setup(recovery, { paying: true });
    e.step_index = 2;
    await svc.advance(e, j);
    expect(sends).toEqual([]);
    expect(e.status).toBe('exited');
  });

  it('exits when the gate says stop (unsubscribed)', async () => {
    const { svc, j, e, sends } = setup(recovery, { gateOk: false });
    await svc.advance(e, j);
    expect(sends).toEqual([]);
    expect(e).toMatchObject({ status: 'exited', exit_reason: 'unsubscribed' });
  });

  // Phase 40.10 — the onboarding journey follows the checklist.
  const nudge: JourneyStep[] = [
    { id: 'c1', type: 'condition', check: { kind: 'setup_complete' }, if_true: 'exit', if_false: 'next' },
    { id: 's1', type: 'send', email_id: 'setup_nudge', props: { day: 1 } },
  ];
  const open = { plan: 'pro', done: 2, total: 6, next: 'first_invoice', complete: false, finished: false };

  it('nudges the next open checklist step', async () => {
    const { svc, j, e, sends } = setup(nudge, { setup: open });
    e.vars = { business_id: 'b1' };
    await svc.advance(e, j);
    expect(sends).toEqual(['setup_nudge']);
    expect(lastProps).toMatchObject({ stepTitle: 'Send your first invoice', done: 2, total: 6, ctaUrl: 'https://app/invoices?setup=first_invoice' });
    expect(e.status).toBe('completed');
  });

  it('stops once setup is complete', async () => {
    const { svc, j, e, sends } = setup(nudge, { setup: { ...open, done: 6, next: 'invite_accountant', complete: true } });
    e.vars = { business_id: 'b1' };
    await svc.advance(e, j);
    expect(sends).toEqual([]);
    expect(e).toMatchObject({ status: 'exited', exit_reason: 'condition: setup_complete was true' });
  });
});

describe('prebuilt journeys', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PREBUILT_JOURNEYS } = require('./journey-seed.service');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { STARTER_TEMPLATES, EMAILS } = require('@tempo/emails');
  const svc = new JourneysService({} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);

  it('are valid and only use emails that exist', () => {
    const keys = new Set(STARTER_TEMPLATES.map((t: any) => t.key));
    for (const j of PREBUILT_JOURNEYS) {
      expect(() => svc.validate(j)).not.toThrow();
      for (const s of j.steps) {
        if (s.type === 'send' && s.template_key) expect(keys.has(s.template_key)).toBe(true);
        if (s.type === 'send' && s.email_id) expect(EMAILS[s.email_id]).toBeDefined();
        if (s.type === 'condition') for (const g of [s.if_true, s.if_false]) if (g && typeof g === 'object') expect(j.steps.some((x: any) => x.id === g.step)).toBe(true);
      }
    }
  });

  it('onboarding follows the checklist and ends on setup.completed', () => {
    const j = PREBUILT_JOURNEYS.find((x: any) => x.key === 'onboarding');
    expect(j.goal_events).toContain('setup.completed');
    expect(j.steps.filter((s: any) => s.type === 'send').map((s: any) => s.email_id)).toEqual(['setup_nudge', 'setup_nudge']);
    expect(j.steps.filter((s: any) => s.type === 'wait').map((s: any) => s.minutes / 1440)).toEqual([1, 2]);
  });

  it('only account notices start on; cold intro only sends the cold template', () => {
    for (const j of PREBUILT_JOURNEYS) if (j.active) expect(j.kind).toBe('transactional');
    const cold = PREBUILT_JOURNEYS.find((j: any) => j.key === 'cold_intro');
    expect(cold.kind).toBe('cold');
    expect(cold.steps.filter((s: any) => s.type === 'send').map((s: any) => s.template_key)).toEqual(['cold_intro']);
  });
});
