import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { GrowthBus } from '../growth/growth-bus';
import { EmailPreferences } from './email-preferences.entity';
import { UnsubscribeCategory } from './unsubscribe.helper';

export interface PreferenceFlags {
  unsubscribe_tips: boolean;
  unsubscribe_broadcasts: boolean;
  unsubscribe_partnership: boolean;
  unsubscribe_cold: boolean;
  unsubscribed_all: boolean;
}

@Injectable()
export class EmailPreferencesService {
  constructor(
    @InjectRepository(EmailPreferences)
    private readonly repo: Repository<EmailPreferences>,
    private readonly dataSource: DataSource,
    private readonly bus: GrowthBus,
  ) {}

  async getPreferences(email: string): Promise<PreferenceFlags> {
    const normalised = email.toLowerCase().trim();
    const prefs = await this.repo.findOne({ where: { email: normalised } });
    if (!prefs) {
      return {
        unsubscribe_tips: false,
        unsubscribe_broadcasts: false,
        unsubscribe_partnership: false,
        unsubscribe_cold: false,
        unsubscribed_all: false,
      };
    }
    return {
      unsubscribe_tips:        prefs.unsubscribe_tips,
      unsubscribe_broadcasts:  prefs.unsubscribe_broadcasts,
      unsubscribe_partnership: prefs.unsubscribe_partnership,
      unsubscribe_cold:        prefs.unsubscribe_cold,
      unsubscribed_all:        prefs.unsubscribed_all,
    };
  }

  async upsertPreferences(email: string, flags: PreferenceFlags): Promise<void> {
    const normalised = email.toLowerCase().trim();
    const existing = await this.repo.findOne({ where: { email: normalised } });
    if (existing) {
      Object.assign(existing, flags);
      await this.repo.save(existing);
    } else {
      await this.repo.save(this.repo.create({ email: normalised, ...flags }));
    }
    // CASL: unsubscribe-from-everything takes effect immediately on the contact
    // (journeys exit, campaigns skip); re-subscribing is only via fresh express consent.
    if (flags.unsubscribed_all) {
      await this.dataSource.query(
        `INSERT INTO contacts (email, unsubscribed_at, consent_source) VALUES ($1, now(), 'unsubscribe')
         ON CONFLICT (email) DO UPDATE SET unsubscribed_at = COALESCE(contacts.unsubscribed_at, now()), updated_at = now()`,
        [normalised],
      );
      this.bus.emit('contact.unsubscribed', { email: normalised });
    }
  }

  async isUnsubscribed(email: string, category: UnsubscribeCategory): Promise<boolean> {
    const normalised = email.toLowerCase().trim();
    const prefs = await this.repo.findOne({ where: { email: normalised } });
    if (!prefs) return false;
    if (prefs.unsubscribed_all) return true;
    switch (category) {
      case 'tips':        return prefs.unsubscribe_tips;
      case 'broadcasts':  return prefs.unsubscribe_broadcasts;
      case 'partnership': return prefs.unsubscribe_partnership;
      case 'cold':        return prefs.unsubscribe_cold;
      default:            return false;
    }
  }

  async getAllUnsubscribes(): Promise<EmailPreferences[]> {
    return this.repo.find({ order: { updated_at: 'DESC' } });
  }

  /** Immediate unsubscribe from one bucket, or from all marketing when null. */
  async unsubscribe(email: string, category: UnsubscribeCategory | null): Promise<void> {
    const current = await this.getPreferences(email);
    const key = category ? (`unsubscribe_${category}` as keyof PreferenceFlags) : 'unsubscribed_all';
    await this.upsertPreferences(email, { ...current, [key]: true });
    // Results: credit the unsubscribe to the last marketing email they got (30 days).
    await this.dataSource.query(
      `UPDATE email_send_log SET unsubscribed_at = now()
        WHERE id = (SELECT id FROM email_send_log
                     WHERE lower(to_email) = $1 AND status = 'sent' AND (campaign_id IS NOT NULL OR journey_id IS NOT NULL)
                       AND sent_at >= now() - INTERVAL '30 days'
                     ORDER BY sent_at DESC LIMIT 1)`,
      [email.toLowerCase().trim()],
    ).catch(() => undefined);
  }
}
