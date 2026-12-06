import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import type { RuleActions, RuleConditions } from '../autopilot/rules-engine';

export type AutopilotRuleSource = 'manual' | 'auto' | 'migrated';

/**
 * Phase 40.8 — one rules engine ("Sorting rules").
 * Replaces classification_rules and personal_classification_rules, which are
 * kept read-only for history; their rows were copied here.
 */
@Entity('autopilot_rules')
@Index(['business_id', 'is_active', 'priority'])
export class AutopilotRule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  business_id: string;

  @Column({ type: 'varchar', length: 160 })
  name: string;

  @Column({ type: 'jsonb', default: {} })
  conditions: RuleConditions;

  @Column({ type: 'jsonb', default: {} })
  actions: RuleActions;

  @Column({ type: 'integer', default: 100 })
  priority: number;

  @Column({ type: 'varchar', length: 20, default: 'manual' })
  source: AutopilotRuleSource;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'integer', default: 0 })
  match_count: number;

  @Column({ type: 'timestamp with time zone', nullable: true })
  last_matched_at: Date | null;

  /** Old classification_rules / personal rule id this was copied from. */
  @Column({ type: 'uuid', nullable: true })
  legacy_rule_id: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  created_by: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;
}
