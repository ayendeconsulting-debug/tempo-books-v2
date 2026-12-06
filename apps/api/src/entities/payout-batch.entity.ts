import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type PayoutBatchStatus = 'draft' | 'approved' | 'paid' | 'cancelled';

/**
 * Phase 40.9 D — one monthly partner payout. Built from commissions past
 * their 30-day hold; Ade approves it in admin, sends the money himself
 * (Stripe or Interac e-Transfer), then marks it paid. Nothing here moves money.
 */
@Entity('partner_payout_batches')
export class PayoutBatch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** First day of the month the payout is for. */
  @Column({ type: 'date' })
  month: string;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status: PayoutBatchStatus;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  total: number;

  @Column({ type: 'int', default: 0 })
  partner_count: number;

  @Column({ type: 'int', default: 0 })
  line_count: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  created_by: string | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  approved_at: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  approved_by: string | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  paid_at: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  paid_by: string | null;

  @Column({ type: 'text', nullable: true })
  paid_note: string | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  cancelled_at: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;
}
