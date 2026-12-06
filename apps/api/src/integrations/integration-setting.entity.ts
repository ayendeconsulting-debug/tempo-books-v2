import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Phase 40.9 C — one row per integration setting. Secrets are stored
 * AES-256-GCM encrypted (value_encrypted) and are never returned by the
 * API; non-secret settings (toggles, sync cursors) use value_plain.
 */
@Entity('integration_settings')
export class IntegrationSetting {
  @PrimaryColumn({ type: 'varchar', length: 80 }) key: string;
  @Column({ type: 'text', nullable: true }) value_encrypted: string | null;
  @Column({ type: 'varchar', length: 8, nullable: true }) last4: string | null;
  @Column({ type: 'text', nullable: true }) value_plain: string | null;
  @Column({ type: 'varchar', length: 255, nullable: true }) updated_by: string | null;
  @UpdateDateColumn({ type: 'timestamptz' }) updated_at: Date;
}
