import { Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ReferralPartner } from '../entities/referral-partner.entity';
import { ReferralEvent } from '../entities/referral-event.entity';
import { ReferralCommission } from '../entities/referral-commission.entity';
import { PayoutBatch } from '../entities/payout-batch.entity';
import { CustomerReferral, ReferralCode } from '../entities/customer-referral.entity';
import { AdminGuard } from '../admin/admin.guard';
import { ReferralsService } from './referrals.service';
import { AdminReferralsController, PartnerApplyController, ReferralsController } from './referrals.controller';
import { CommandCenterModule } from '../command-center/command-center.module';
import { CustomerReferralsService } from './customer-referrals.service';
import { PartnerProgramService } from './partner-program.service';
import { ProgramSettingsService } from './program-settings.service';
import { ReferralStripe } from './referral-stripe';

const DAILY_QUEUE = 'referrals-daily';

@Injectable()
export class ReferralsScheduler implements OnModuleInit {
  private readonly logger = new Logger(ReferralsScheduler.name);
  constructor(@InjectQueue(DAILY_QUEUE) private readonly queue: Queue) {}
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    void this.queue.add('daily', {}, { repeat: { pattern: '30 10 * * *' }, jobId: 'referrals-daily', removeOnComplete: 20, removeOnFail: 20 })
      .catch((err) => this.logger.error(`Could not schedule referral jobs: ${(err as Error).message}`));
  }
}

/** Daily 10:30 UTC: referrer credits past their hold; on the 1st, draft the payout batch. */
@Processor(DAILY_QUEUE)
export class ReferralsDailyProcessor extends WorkerHost {
  constructor(private readonly customers: CustomerReferralsService, private readonly program: PartnerProgramService) { super(); }
  async process(): Promise<void> {
    await this.customers.runCredits();
    await this.program.monthly();
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ReferralPartner,
      ReferralEvent,
      ReferralCommission,
      PayoutBatch,
      ReferralCode,
      CustomerReferral,
    ]),
    BullModule.registerQueue({ name: DAILY_QUEUE }),
    CommandCenterModule,
  ],
  controllers: [ReferralsController, PartnerApplyController, AdminReferralsController],
  providers: [
    AdminGuard, ReferralsService, CustomerReferralsService, PartnerProgramService, ProgramSettingsService, ReferralStripe,
    ReferralsScheduler, ReferralsDailyProcessor,
  ],
  exports: [ReferralsService],
})
export class ReferralsModule {}
