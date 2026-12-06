import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { PAST_DUE_GRACE_DAYS, PLAN_LABEL } from '@tempo/core';
import { EmailService } from '../email/email.service';
import { Subscription } from '../entities/subscription.entity';

export const BILLING_STATE_QUEUE = 'billing-state';

/**
 * Daily: a business that has been past_due for more than 7 days becomes
 * read_only (view and export only). Data is never deleted. Comp accounts
 * are never touched. Paying again (invoice.paid) reopens the account.
 */
@Processor(BILLING_STATE_QUEUE)
export class BillingStateProcessor extends WorkerHost {
  private readonly logger = new Logger(BillingStateProcessor.name);

  constructor(
    @InjectRepository(Subscription)
    private readonly subscriptionRepo: Repository<Subscription>,
    private readonly emailService: EmailService,
  ) {
    super();
  }

  async process(): Promise<void> {
    const moved = await this.moveOverduePastDueToReadOnly();
    this.logger.log(`Billing state check done - ${moved} business(es) moved to read only`);
  }

  async moveOverduePastDueToReadOnly(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - PAST_DUE_GRACE_DAYS * 86_400_000);
    const overdue = await this.subscriptionRepo.find({
      where: { status: 'past_due', is_comp: false, past_due_since: LessThan(cutoff) },
    });
    for (const sub of overdue) {
      await this.subscriptionRepo.update(sub.id, { status: 'read_only', read_only_since: now });
      this.logger.warn(`Business ${sub.business_id} is read only after ${PAST_DUE_GRACE_DAYS} days past due`);
      if (sub.customer_email) {
        const app = this.emailService.appUrl;
        void this.emailService.sendReadOnly(sub.customer_email, {
          firstName: 'there',
          planName: (PLAN_LABEL as Record<string, string>)[sub.plan] ?? 'Tempo Books',
          portalUrl: `${app}/settings`,
          exportUrl: `${app}/reports`,
        });
      }
    }
    return overdue.length;
  }
}
