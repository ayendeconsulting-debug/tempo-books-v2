import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

export type CommissionStatus = 'accrued' | 'paid' | 'voided';

@Entity('referral_commissions')
@Index(['partner_id', 'status'])
export class ReferralCommission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  partner_id: string;

  /** FK to the converted event in referral_events */
  @Column({ type: 'uuid' })
  referral_event_id: string;

  @Column({ type: 'date' })
  period_start: string;

  @Column({ type: 'date' })
  period_end: string;

  /** MRR for this subscriber in this period (CAD) */
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  mrr_amount: number;

  /** Calculated commission (CAD) */
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  commission_amount: number;

  @Column({
    type: 'enum',
    enum: ['accrued', 'paid', 'voided'],
    default: 'accrued',
  })
  status: CommissionStatus;

  /** Phase 40.9 D: payable only after this (30 days after the payment, in case of refunds). */
  @Column({ type: 'timestamp with time zone', default: () => "now() + interval '30 days'" })
  hold_until: Date;

  @Column({ type: 'varchar', length: 80, nullable: true })
  stripe_invoice_id: string | null;

  @Column({ type: 'uuid', nullable: true })
  payout_batch_id: string | null;

  /** Refund cents already reflected (so a second refund event only adjusts the difference). */
  @Column({ type: 'int', default: 0 })
  refunded_cents: number;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  /** Set when manually marked as paid */
  @Column({ type: 'timestamp with time zone', nullable: true })
  paid_at: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;
}
