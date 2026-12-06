import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Phase 40.9 D — each business's own share code (gettempo.ca/sign-up?ref=code). */
@Entity('referral_codes')
export class ReferralCode {
  @PrimaryColumn({ type: 'uuid' })
  business_id: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  code: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;
}

/**
 * signed_up: friend joined with the link (gets 50% off the first month at checkout)
 * held:      friend's first payment cleared; referrer's credit waits 30 days
 * credited:  one month added to the referrer's Stripe customer balance
 * void:      refunded, fraud check, or referrer can't receive credit
 */
export type CustomerReferralStatus = 'signed_up' | 'held' | 'credited' | 'void';

@Entity('customer_referrals')
export class CustomerReferral {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  referrer_business_id: string;

  @Column({ type: 'varchar', length: 50 })
  code: string;

  /** Clerk user id of the friend; one referral per person, ever. */
  @Column({ type: 'varchar', length: 255, unique: true })
  referred_user_id: string;

  @Column({ type: 'uuid', nullable: true })
  referred_business_id: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  referred_email: string | null;

  @Column({ type: 'varchar', length: 20, default: 'signed_up' })
  status: CustomerReferralStatus;

  @Column({ type: 'varchar', length: 80, nullable: true })
  discount_coupon: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  first_invoice_id: string | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  first_paid_at: Date | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  credit_due_at: Date | null;

  @Column({ type: 'int', nullable: true })
  credit_cents: number | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  credited_at: Date | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  stripe_balance_txn: string | null;

  @Column({ type: 'text', nullable: true })
  void_reason: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  fraud_flags: { at: string; reason: string }[];

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;
}
