import { CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/** Phase 40.10 — first-visit page tips a person has dismissed (per user, every business). */
@Entity('user_page_tips')
export class UserPageTip {
  /** Clerk user id. */
  @PrimaryColumn({ type: 'varchar', length: 255 }) user_id: string;
  @PrimaryColumn({ type: 'varchar', length: 40 }) page: string;
  @CreateDateColumn({ type: 'timestamptz' }) dismissed_at: Date;
}
