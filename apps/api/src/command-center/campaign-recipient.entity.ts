import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Campaign } from './campaign.entity';

/** held = waiting for the A/B winner; skipped = blocked by consent or suppression (CASL). */
export type RecipientStatus = 'pending' | 'held' | 'sent' | 'failed' | 'skipped';

@Entity('campaign_recipients')
export class CampaignRecipient {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  campaign_id: string;

  @ManyToOne(() => Campaign, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'campaign_id' })
  campaign: Campaign;

  @Column({ length: 255 })
  email: string;

  @Column({ length: 255, nullable: true })
  business_name: string;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: RecipientStatus;

  @Column({ type: 'timestamptz', nullable: true })
  sent_at: Date | null;

  @Column({ length: 500, nullable: true })
  error_message: string;

  /** Phase 40.9: subject variant and which run of a recurring campaign. */
  @Column({ type: 'varchar', length: 1, nullable: true })
  variant: 'a' | 'b' | null;

  @Column({ type: 'int', default: 1 })
  run_number: number;
}
