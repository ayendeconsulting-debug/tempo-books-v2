import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Phase 40.9 B — one row of sending safety settings (id = 1). */
@Entity('growth_settings')
export class GrowthSettings {
  @PrimaryColumn({ type: 'int' }) id: number;
  /** Pause-all: no marketing email leaves (transactional still does). */
  @Column({ type: 'boolean', default: false }) paused: boolean;
  @Column({ type: 'int', default: 500 }) daily_cap: number;
  @Column({ type: 'int', default: 3 }) marketing_gap_days: number;
  @Column({ type: 'int', default: 8 }) window_start_hour: number;
  @Column({ type: 'int', default: 21 }) window_end_hour: number;
  @Column({ type: 'varchar', length: 64, default: 'America/Toronto' }) default_timezone: string;
  /** Sends larger than this need a typed confirmation. */
  @Column({ type: 'int', default: 250 }) large_send_threshold: number;
  /** Staging only: 1 = real time; 0.001 makes a day about 86 seconds. */
  @Column({ type: 'double precision', default: 1 }) wait_scale: number;
  /** Staging only: ignore the sending window and the 3-day gap. */
  @Column({ type: 'boolean', default: false }) test_mode: boolean;
  @Column({ type: 'int', default: 3 }) bank_reminder_days: number;
  @Column({ type: 'int', default: 60 }) lead_lost_days: number;
  @Column({ type: 'varchar', length: 255, nullable: true }) updated_by: string | null;
  @UpdateDateColumn({ type: 'timestamptz' }) updated_at: Date;
}
