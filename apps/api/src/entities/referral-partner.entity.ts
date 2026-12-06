import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export type ReferralPartnerType = 'bank' | 'accountant' | 'user' | 'community';
export type CommissionType = 'percentage' | 'flat';
export type PartnerStatus = 'pending' | 'approved' | 'rejected';
export type PayoutMethod = 'stripe' | 'etransfer';

@Entity('referral_partners')
export class ReferralPartner {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({
    type: 'enum',
    enum: ['bank', 'accountant', 'user', 'community'],
  })
  type: ReferralPartnerType;

  @Column({ type: 'varchar', length: 255 })
  email: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 50 })
  referral_code: string;

  @Column({
    type: 'enum',
    enum: ['percentage', 'flat'],
    default: 'percentage',
  })
  commission_type: CommissionType;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  commission_value: number;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  /** Phase 40.9 D: applications start pending unless the auto-approve rule passes. */
  @Column({ type: 'varchar', length: 20, default: 'approved' })
  status: PartnerStatus;

  @Column({ type: 'varchar', length: 255, nullable: true })
  company: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  website: string | null;

  /** Who they would refer, in their words (application form). */
  @Column({ type: 'text', nullable: true })
  audience: string | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  applied_at: Date | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  decided_at: Date | null;

  /** Admin user id, or 'rule' when auto-approved. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  decided_by: string | null;

  @Column({ type: 'text', nullable: true })
  decision_reason: string | null;

  /** How Ade pays them by hand. Never bank numbers: Stripe or an Interac e-Transfer email. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  payout_method: PayoutMethod | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  payout_email: string | null;

  /** Fraud check tripped: commissions keep accruing but stay out of payout batches until cleared. */
  @Column({ type: 'boolean', default: false })
  review_hold: boolean;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  fraud_flags: { at: string; reason: string }[];

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;
}
