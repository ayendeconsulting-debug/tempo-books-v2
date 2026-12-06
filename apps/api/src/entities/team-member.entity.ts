import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export type TeamRole = 'accountant' | 'viewer';
export type TeamMemberStatus = 'pending' | 'active' | 'revoked' | 'removed' | 'expired';

/**
 * People the owner has invited to a business (Phase 40.3).
 *
 * One row per invitation. A row starts 'pending' (Clerk organization
 * invitation sent) or 'active' (an existing Clerk user added straight away),
 * becomes 'active' when the invite is accepted, and ends as 'revoked'
 * (invite withdrawn), 'removed' (access taken away) or 'expired' (access
 * end date passed). Pending and active rows count against the plan's caps.
 */
@Entity('team_members')
@Index(['business_id', 'status'])
export class TeamMember {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  business_id: string;

  @Column({ type: 'varchar', length: 255 })
  email: string;

  @Column({ type: 'enum', enum: ['accountant', 'viewer'], enumName: 'team_role' })
  role: TeamRole;

  @Column({
    type: 'enum',
    enum: ['pending', 'active', 'revoked', 'removed', 'expired'],
    enumName: 'team_member_status',
    default: 'pending',
  })
  status: TeamMemberStatus;

  @Index()
  @Column({ type: 'varchar', length: 255, nullable: true })
  clerk_invitation_id: string | null;

  @Index()
  @Column({ type: 'varchar', length: 255, nullable: true })
  clerk_user_id: string | null;

  @Column({ type: 'varchar', length: 255 })
  invited_by_clerk_id: string;

  /** Optional end of access, chosen by the owner. */
  @Column({ type: 'timestamp with time zone', nullable: true })
  access_expires_at: Date | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  invited_at: Date | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  accepted_at: Date | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  ended_at: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;
}
