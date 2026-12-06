import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type Goto = 'next' | 'exit' | { step: string };

export type ConditionCheck =
  | { kind: 'has_bank' }
  | { kind: 'is_paying' }
  | { kind: 'past_due' }
  | { kind: 'plan_is'; value: string }
  | { kind: 'has_tag'; value: string }
  | { kind: 'opened_previous' }
  | { kind: 'clicked_previous' }
  | { kind: 'autopilot_active' }
  /** Phase 40.10: every required getting started step is done. */
  | { kind: 'setup_complete' };

export type JourneyStep =
  | { id: string; type: 'send'; template_key?: string; template_id?: string; email_id?: string; props?: Record<string, any>; subject_b?: string }
  | { id: string; type: 'wait'; minutes: number }
  | { id: string; type: 'condition'; check: ConditionCheck; if_true?: Goto; if_false?: Goto }
  | { id: string; type: 'tag'; add?: string[]; remove?: string[] }
  | { id: string; type: 'update_lead'; status: 'new' | 'contacted' | 'nurturing' | 'converted' | 'lost' };

/**
 * Phase 40.9 B — a journey: trigger -> steps, with goal events that take a
 * contact out as soon as they happen (paid, unsubscribed, replied...).
 */
@Entity('journeys')
export class Journey {
  @PrimaryGeneratedColumn('uuid') id: string;

  /** Prebuilt journeys have a stable key. */
  @Column({ type: 'varchar', length: 80, nullable: true, unique: true }) key: string | null;

  @Column({ type: 'varchar', length: 160 }) name: string;
  @Column({ type: 'varchar', length: 500, nullable: true }) description: string | null;

  @Index('IDX_journeys_trigger')
  @Column({ type: 'varchar', length: 80 }) trigger_event: string;
  /** e.g. { plan: 'basic' } or for date triggers { month: 1, day: 15 }. */
  @Column({ type: 'jsonb', nullable: true }) trigger_filter: Record<string, any> | null;

  @Column({ type: 'jsonb', default: () => "'[]'" }) goal_events: string[];

  /** marketing: consent, caps and quiet hours apply. transactional: account notices, never blocked. cold: CASL-limited cold outreach only. */
  @Column({ type: 'varchar', length: 20, default: 'marketing' }) kind: 'marketing' | 'transactional' | 'cold';

  /** Days before someone may enter again (null = never again). */
  @Column({ type: 'int', nullable: true }) reentry_days: number | null;

  @Column({ type: 'jsonb', default: () => "'[]'" }) steps: JourneyStep[];

  @Column({ type: 'boolean', default: false }) is_active: boolean;
  @Column({ type: 'timestamptz', nullable: true }) activated_at: Date | null;
  @Column({ type: 'varchar', length: 255, nullable: true }) activated_by: string | null;

  @CreateDateColumn({ type: 'timestamptz' }) created_at: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updated_at: Date;
}
