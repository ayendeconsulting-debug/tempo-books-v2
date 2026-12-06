import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Phase 40.7 — one row for every data-changing action taken from the admin
 * console (who, when, what). Written by AdminAuditInterceptor; never edited.
 */
@Entity('admin_audit_logs')
@Index('IDX_admin_audit_logs_created_at', ['created_at'])
@Index('IDX_admin_audit_logs_admin_created', ['admin_user_id', 'created_at'])
export class AdminAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Clerk user ID of the admin. */
  @Column({ type: 'varchar', length: 255 })
  admin_user_id: string;

  /** Short label, e.g. "campaign.send" or "business.comp". */
  @Column({ type: 'varchar', length: 80 })
  action: string;

  @Column({ type: 'varchar', length: 10 })
  method: string;

  @Column({ type: 'varchar', length: 300 })
  path: string;

  /** The business, lead, campaign... the action was about, when known. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  target_id: string | null;

  /** Request body with secrets and long text trimmed. */
  @Column({ type: 'jsonb', nullable: true })
  details: Record<string, any> | null;

  @Column({ type: 'smallint' })
  status_code: number;

  @Column({ type: 'boolean' })
  success: boolean;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;
}
