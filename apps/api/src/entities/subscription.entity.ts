import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

import type { Plan, SubscriptionStatus as CoreSubscriptionStatus } from '@tempo/core';

export type SubscriptionPlan   = Plan;
export type SubscriptionStatus = CoreSubscriptionStatus;
export type BillingCycle       = 'monthly' | 'annual';

@Entity('subscriptions')
export class Subscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'uuid' })
  business_id: string;

  @Index()
  @Column({ type: 'varchar', length: 255, nullable: true })
  stripe_customer_id: string;

  @Index()
  @Column({ type: 'varchar', length: 255, nullable: true })
  stripe_subscription_id: string;

  @Column({
    type: 'enum',
    enum: ['basic', 'pro', 'business'],
    default: 'basic',
  })
  plan: SubscriptionPlan;

  @Column({
    type: 'enum',
    enum: ['incomplete', 'active', 'past_due', 'read_only', 'cancelled'],
    default: 'incomplete',
  })
  status: SubscriptionStatus;

  @Column({
    type: 'enum',
    enum: ['monthly', 'annual'],
    default: 'monthly',
  })
  billing_cycle: BillingCycle;

  @Column({ type: 'varchar', length: 3, default: 'cad' })
  currency: string;

  /** When the subscription first went past_due (start of the 7-day grace). */
  @Column({ type: 'timestamp with time zone', nullable: true, default: null })
  past_due_since: Date | null;

  /** When the business became read_only. */
  @Column({ type: 'timestamp with time zone', nullable: true, default: null })
  read_only_since: Date | null;

  /** Subscription is set to end at current_period_end. */
  @Column({ type: 'boolean', default: false })
  cancel_at_period_end: boolean;

  /** Downgrade booked for the end of the period (null when none). */
  @Column({ type: 'enum', enum: ['basic', 'pro', 'business'], enumName: 'subscriptions_plan_enum', nullable: true, default: null })
  scheduled_plan: SubscriptionPlan | null;

  @Column({ type: 'enum', enum: ['monthly', 'annual'], enumName: 'subscriptions_billing_cycle_enum', nullable: true, default: null })
  scheduled_billing_cycle: BillingCycle | null;

  @Column({ type: 'timestamp with time zone', nullable: true, default: null })
  scheduled_change_at: Date | null;

  /** Stripe subscription schedule that carries a booked downgrade. */
  @Column({ type: 'varchar', length: 255, nullable: true, default: null })
  stripe_schedule_id: string | null;

  /**
   * Complimentary / ambassador account: full access to `plan` with no Stripe
   * subscription. Never moved to past_due or read_only by billing jobs.
   */
  @Column({ type: 'boolean', default: false })
  is_comp: boolean;

  @Column({ type: 'varchar', length: 255, nullable: true, default: null })
  comp_note: string | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  current_period_end: Date | null;

  /** Customer email stored on checkout completion. */
  @Column({ type: 'varchar', length: 255, nullable: true, default: null })
  customer_email: string | null;

  /**
   * Normalized monthly revenue in cents CAD.
   * For monthly plans: equals Stripe unit_amount.
   * For annual plans: equals Math.round(unit_amount / 12).
   * Set from Stripe webhooks (checkout.session.completed, customer.subscription.updated).
   */
  @Column({ type: 'integer', nullable: true, default: null })
  monthly_amount_cents: number | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;
}
