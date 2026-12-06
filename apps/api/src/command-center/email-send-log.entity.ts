import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index,
} from 'typeorm';

export type EmailSendStatus = 'sent' | 'failed' | 'skipped_unsubscribed' | 'skipped_rule' | 'scheduled';

/**
 * Every email attempt (Phase 40.9: one row per send from MailerService).
 * Delivery results (delivered, opened, clicked, bounced, complained,
 * unsubscribed) arrive from Resend webhooks and are stamped on the row by
 * resend_id; converted_at is set when a journey/campaign goal is reached.
 */
@Entity('email_send_log')
@Index('IDX_email_send_log_to_email', ['to_email', 'sent_at'])
export class EmailSendLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 255 })
  to_email: string;

  @Column({ length: 100 })
  template_name: string;

  @Column({ length: 255 })
  subject: string;

  @Column({ length: 100 })
  trigger: string;

  @Column({ type: 'varchar', length: 30, default: 'sent' })
  status: EmailSendStatus;

  @Index('IDX_email_send_log_resend_id')
  @Column({ type: 'varchar', length: 255, nullable: true })
  resend_id: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  error_message: string | null;

  @Index('IDX_email_send_log_campaign')
  @Column({ type: 'uuid', nullable: true })
  campaign_id: string | null;

  @Index('IDX_email_send_log_journey')
  @Column({ type: 'uuid', nullable: true })
  journey_id: string | null;

  /** Step ids are short stable strings inside the journey's steps json. */
  @Column({ type: 'varchar', length: 40, nullable: true })
  journey_step_id: string | null;

  @Column({ type: 'uuid', nullable: true })
  contact_id: string | null;

  /** Subject A/B variant ("a" or "b"). */
  @Column({ type: 'varchar', length: 4, nullable: true })
  variant: string | null;

  @Column({ type: 'timestamptz', nullable: true }) delivered_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) opened_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) clicked_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) bounced_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) complained_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) unsubscribed_at: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) converted_at: Date | null;

  @CreateDateColumn()
  sent_at: Date;
}
