import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('journey_enrollments')
@Index('IDX_journey_enrollments_journey_contact', ['journey_id', 'contact_id'])
@Index('IDX_journey_enrollments_due', ['status', 'next_run_at'])
export class JourneyEnrollment {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) journey_id: string;
  @Column({ type: 'uuid' }) contact_id: string;
  @Column({ type: 'varchar', length: 255 }) email: string;
  @Column({ type: 'varchar', length: 20, default: 'active' }) status: 'active' | 'completed' | 'exited';
  @Column({ type: 'int', default: 0 }) step_index: number;
  @Column({ type: 'timestamptz', nullable: true }) next_run_at: Date | null;
  /** Values from the trigger event (plan, checkout_url, business_id...). */
  @Column({ type: 'jsonb', default: () => "'{}'" }) vars: Record<string, any>;
  @Column({ type: 'varchar', length: 120, nullable: true }) exit_reason: string | null;
  @Column({ type: 'varchar', length: 500, nullable: true }) last_error: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) enrolled_at: Date;
  @Column({ type: 'timestamptz', nullable: true }) finished_at: Date | null;
}
