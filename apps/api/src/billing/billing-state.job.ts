import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { BILLING_STATE_QUEUE } from './billing-state.processor';

@Injectable()
export class BillingStateJob implements OnModuleInit {
  private readonly logger = new Logger(BillingStateJob.name);

  constructor(@InjectQueue(BILLING_STATE_QUEUE) private readonly queue: Queue) {}

  async onModuleInit(): Promise<void> {
    await this.queue.add(
      'daily-billing-state',
      {},
      { repeat: { pattern: '0 9 * * *' }, removeOnComplete: 10, removeOnFail: 5 },
    );
    this.logger.log('Billing state check registered - daily at 09:00 UTC');
  }
}
