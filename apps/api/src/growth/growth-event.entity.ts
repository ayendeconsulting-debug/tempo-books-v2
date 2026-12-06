import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Every growth event (sign-up, payment failed, lead created...), for goals and reporting. */
@Entity('growth_events')
@Index('IDX_growth_events_email_type', ['email', 'type', 'created_at'])
export class GrowthEvent {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index('IDX_growth_events_type')
  @Column({ type: 'varchar', length: 80 }) type: string;
  @Column({ type: 'varchar', length: 255, nullable: true }) email: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'" }) payload: Record<string, any>;
  @CreateDateColumn({ type: 'timestamptz' }) created_at: Date;
}
