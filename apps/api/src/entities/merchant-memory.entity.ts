import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export type MemoryChoiceKind = 'category' | 'personal' | 'split' | 'transfer' | 'ignore';

/**
 * Phase 40.8 — what this business does with each merchant.
 *
 * One row per (business, cleaned merchant key). Every confirmation and every
 * correction updates it; Autopilot reads it as the "memory" signal.
 */
@Entity('merchant_memory')
@Index(['business_id', 'merchant_key'], { unique: true })
export class MerchantMemory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  business_id: string;

  @Column({ type: 'varchar', length: 120 })
  merchant_key: string;

  @Column({ type: 'varchar', length: 160 })
  display_name: string;

  @Column({ type: 'varchar', length: 20, default: 'category' })
  choice_kind: MemoryChoiceKind;

  @Column({ type: 'uuid', nullable: true })
  account_id: string | null;

  @Column({ type: 'uuid', nullable: true })
  tax_code_id: string | null;

  @Column({ type: 'boolean', nullable: true })
  is_personal: boolean | null;

  @Column({ type: 'uuid', nullable: true })
  personal_category_id: string | null;

  @Column({ type: 'smallint', nullable: true })
  business_use_pct: number | null;

  @Column({ type: 'integer', default: 0 })
  confirmations: number;

  @Column({ type: 'integer', default: 0 })
  corrections: number;

  /** Same choice made this many times in a row. Drives auto-created rules. */
  @Column({ type: 'integer', default: 0 })
  same_choice_streak: number;

  /** We already asked "Always do this?" for the current choice. */
  @Column({ type: 'boolean', default: false })
  always_asked: boolean;

  @Column({ type: 'timestamp with time zone', nullable: true })
  last_choice_at: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;
}
