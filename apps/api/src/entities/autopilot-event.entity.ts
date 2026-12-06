import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

export type AutopilotEventAction =
  | 'auto_posted'
  | 'suggested'
  | 'review'
  | 'confirmed'
  | 'corrected'
  | 'undone'
  | 'rule_created'
  | 'paused';

/**
 * Phase 40.8 — what Autopilot did and what people did with it.
 * Feeds the automation %, correction rate, weekly summary and admin metrics.
 */
@Entity('autopilot_events')
@Index(['business_id', 'created_at'])
@Index(['raw_transaction_id'])
export class AutopilotEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  business_id: string;

  @Column({ type: 'uuid', nullable: true })
  raw_transaction_id: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  merchant_key: string | null;

  @Column({ type: 'varchar', length: 20 })
  action: AutopilotEventAction;

  @Column({ type: 'smallint', nullable: true })
  score: number | null;

  @Column({ type: 'jsonb', nullable: true })
  sources: string[] | null;

  @Column({ type: 'jsonb', nullable: true })
  detail: Record<string, any> | null;

  @Column({ type: 'uuid', nullable: true })
  journal_entry_id: string | null;

  /** Clerk user id, or 'autopilot'. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  user_id: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;
}
