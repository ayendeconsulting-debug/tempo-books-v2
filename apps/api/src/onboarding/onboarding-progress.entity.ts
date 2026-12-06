import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Phase 40.10 — setup checklist state, one row per business.
 * Step completion itself is read from real data; this row keeps when each
 * step was first seen done (for admin drop-off and activation numbers),
 * the hide / finished switches and the sample data switch.
 */
@Entity('onboarding_progress')
export class OnboardingProgress {
  @PrimaryColumn({ type: 'uuid' }) business_id: string;
  /** Plan when the checklist was last read. */
  @Column({ type: 'varchar', length: 20, nullable: true }) plan: string | null;
  /** { [step id]: ISO time first seen done }. Steps stay ticked once done. */
  @Column({ type: 'jsonb', default: () => "'{}'" }) steps: Record<string, string>;
  @Column({ type: 'timestamptz', nullable: true }) hidden_at: Date | null;
  /** Every required step done. */
  @Column({ type: 'timestamptz', nullable: true }) completed_at: Date | null;
  /** The "You're all set" card was closed. The checklist never shows again. */
  @Column({ type: 'timestamptz', nullable: true }) finished_at: Date | null;
  /** Sample data mode (nothing sample is ever stored; this is only the switch). */
  @Column({ type: 'boolean', default: false }) sample_mode: boolean;
  @Column({ type: 'timestamptz', nullable: true }) sample_started_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) sample_cleared_at: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) created_at: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updated_at: Date;
}
