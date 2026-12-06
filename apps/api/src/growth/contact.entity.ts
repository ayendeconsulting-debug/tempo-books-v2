import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * CASL consent types (Phase 40.9 E).
 * - express: they opted in (sign-up box, form with consent, partner apply).
 * - implied_purchase: paying customer; valid 2 years after the last purchase.
 * - implied_inquiry: asked us something; valid 6 months after the inquiry.
 * - cold: no relationship (Apollo). Only the CASL-limited cold journey may email them.
 * - none: no marketing at all.
 */
export type ConsentType = 'express' | 'implied_purchase' | 'implied_inquiry' | 'cold' | 'none';
export const CONSENT_RANK: Record<ConsentType, number> = { none: 0, cold: 1, implied_inquiry: 2, implied_purchase: 3, express: 4 };

/** Everyone we may email: customers, leads and partners, one row per address. */
@Entity('contacts')
export class Contact {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  @Column({ type: 'varchar', length: 100, nullable: true }) first_name: string | null;
  @Column({ type: 'varchar', length: 100, nullable: true }) last_name: string | null;
  @Column({ type: 'varchar', length: 255, nullable: true }) company: string | null;

  @Index('IDX_contacts_company_domain')
  @Column({ type: 'varchar', length: 255, nullable: true }) company_domain: string | null;

  /** IANA time zone for the sending window. */
  @Column({ type: 'varchar', length: 64, default: 'America/Toronto' }) timezone: string;

  @Column({ type: 'varchar', length: 20, default: 'other' }) kind: 'customer' | 'lead' | 'partner' | 'other';
  @Column({ type: 'uuid', nullable: true }) lead_id: string | null;
  @Column({ type: 'uuid', nullable: true }) business_id: string | null;
  @Column({ type: 'uuid', nullable: true }) partner_id: string | null;

  @Column({ type: 'varchar', length: 20, default: 'none' }) consent_type: ConsentType;
  @Column({ type: 'varchar', length: 120, nullable: true }) consent_source: string | null;
  @Column({ type: 'timestamptz', nullable: true }) consent_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) consent_expires_at: Date | null;

  @Column({ type: 'timestamptz', nullable: true }) unsubscribed_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) bounced_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) complained_at: Date | null;

  @Column({ type: 'jsonb', default: () => "'[]'" }) tags: string[];
  @Column({ type: 'jsonb', default: () => "'{}'" }) attributes: Record<string, any>;

  @Column({ type: 'timestamptz', nullable: true }) last_marketing_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' }) created_at: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updated_at: Date;
}
