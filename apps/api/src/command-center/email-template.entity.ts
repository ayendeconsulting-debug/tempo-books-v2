import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Block } from '@tempo/emails';

/**
 * Admin-editable marketing template (Phase 40.9). Content is a list of
 * blocks rendered inside the shared email layout; raw HTML is no longer
 * accepted. Rows from before 40.9 keep their html_body for history but are
 * archived (archived_at set, is_active false) and can't be sent.
 */
@Entity('email_templates')
export class EmailTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true, length: 100 })
  name: string;

  /** Stable key for starter templates journeys refer to (e.g. win_back). */
  @Column({ type: 'varchar', length: 80, nullable: true, unique: true })
  key: string | null;

  @Column({ length: 255, nullable: true })
  description: string;

  @Column({ length: 255 })
  subject: string;

  /** Inbox preview line (preheader). */
  @Column({ type: 'varchar', length: 255, nullable: true })
  preview: string | null;

  @Column({ type: 'jsonb', nullable: true })
  blocks: Block[] | null;

  /** CASL unsubscribe bucket: tips | broadcasts | partnership | cold. */
  @Column({ type: 'varchar', length: 20, default: 'tips' })
  category: 'tips' | 'broadcasts' | 'partnership' | 'cold';

  /** Pre-40.9 raw HTML (archived templates only). */
  @Column({ type: 'text', nullable: true })
  html_body: string | null;

  @Column({ length: 255, nullable: true })
  from_email: string;

  @Column({ length: 100, nullable: true })
  from_name: string;

  @Column({ type: 'jsonb', default: '[]' })
  variables: string[];

  @Column({ default: true })
  is_active: boolean;

  /** When AI drafted or changed the copy and no person has approved it yet. */
  @Column({ type: 'boolean', default: false })
  needs_approval: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  approved_at: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  approved_by: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  archived_at: Date | null;

  @Column({ default: 1 })
  version: number;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
