import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { Contact } from './contact.entity';
import { GrowthSettings } from './growth-settings.entity';
import { marketingBlock } from './contacts.service';

/** ok, or blocked: stop = never send (consent/suppression); otherwise retry at retryAt. */
export interface GateResult {
  ok: boolean;
  stop?: boolean;
  reason?: string;
  retryAt?: Date;
}

const HOUR = 3_600_000;

/** Local hour and minute in a time zone (falls back to Toronto). */
export function localTime(at: Date, tz: string): { hour: number; minute: number } {
  const fmt = (zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(at);
  let parts: Intl.DateTimeFormatPart[];
  try { parts = fmt(tz); } catch { parts = fmt('America/Toronto'); }
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { hour: get('hour'), minute: get('minute') };
}

/** Next moment inside the sending window (now if already inside). */
export function nextWindow(at: Date, tz: string, startHour: number, endHour: number): Date {
  const { hour, minute } = localTime(at, tz);
  if (hour >= startHour && hour < endHour) return at;
  const hoursAhead = (startHour - hour + 24) % 24 || 24;
  return new Date(at.getTime() + hoursAhead * HOUR - minute * 60_000);
}

/** Start of today in Toronto, as an instant. */
export function startOfTodayToronto(now = new Date()): Date {
  const { hour, minute } = localTime(now, 'America/Toronto');
  return new Date(now.getTime() - hour * HOUR - minute * 60_000 - now.getSeconds() * 1000 - now.getMilliseconds());
}

/**
 * Phase 40.9 B — sending safety for marketing email. Transactional email
 * is never blocked. Marketing must pass: consent and suppression (stop),
 * pause-all, one marketing email per contact per N days, daily cap and the
 * sending window in the contact's time zone (wait and retry).
 */
@Injectable()
export class GrowthGateService {
  constructor(
    @InjectRepository(GrowthSettings) private readonly settingsRepo: Repository<GrowthSettings>,
    @InjectRepository(Contact) private readonly contactRepo: Repository<Contact>,
  ) {}

  async settings(): Promise<GrowthSettings> {
    let s = await this.settingsRepo.findOne({ where: { id: 1 } });
    if (!s) s = await this.settingsRepo.save(this.settingsRepo.create({ id: 1 }));
    return s;
  }

  async check(contact: Contact, kind: 'marketing' | 'transactional' | 'cold', now = new Date(), s?: GrowthSettings): Promise<GateResult> {
    if (kind === 'transactional') return { ok: true };
    const settings = s ?? (await this.settings());
    const block = marketingBlock(contact, kind === 'cold' ? 'cold' : 'marketing', now);
    if (block) return { ok: false, stop: true, reason: block };
    if (settings.paused) return { ok: false, stop: false, reason: 'paused', retryAt: new Date(now.getTime() + HOUR) };

    if (!settings.test_mode && contact.last_marketing_at) {
      const free = new Date(contact.last_marketing_at.getTime() + settings.marketing_gap_days * 24 * HOUR);
      if (free > now) return { ok: false, stop: false, reason: `one marketing email per ${settings.marketing_gap_days} days`, retryAt: free };
    }

    const sentToday = await this.contactRepo.count({ where: { last_marketing_at: MoreThanOrEqual(startOfTodayToronto(now)) } });
    if (sentToday >= settings.daily_cap) {
      return { ok: false, stop: false, reason: 'daily cap reached', retryAt: new Date(startOfTodayToronto(now).getTime() + 24 * HOUR + settings.window_start_hour * HOUR) };
    }

    if (!settings.test_mode) {
      const tz = contact.timezone || settings.default_timezone;
      const at = nextWindow(now, tz, settings.window_start_hour, settings.window_end_hour);
      if (at > now) return { ok: false, stop: false, reason: 'outside sending window', retryAt: at };
    }
    return { ok: true };
  }
}
