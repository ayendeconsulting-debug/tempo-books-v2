import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { Subscription } from '../entities/subscription.entity';
import { AiUsageLog } from '../entities/ai-usage-log.entity';
import { BillingService } from './billing.service';
import { BillingAlertService } from './billing-alert.service';
import { BillingController } from './billing.controller';
import { BillingStateProcessor, BILLING_STATE_QUEUE } from './billing-state.processor';
import { BillingStateJob } from './billing-state.job';
import { EmailModule } from '../email/email.module';
import { ReferralsModule } from '../referrals/referrals.module';
import { BusinessesModule } from '../businesses/businesses.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Subscription,
      AiUsageLog,
    ]),
    BullModule.registerQueue(
      { name: BILLING_STATE_QUEUE },
    ),
    EmailModule,
    ReferralsModule,
    BusinessesModule,
  ],
  controllers: [BillingController],
  providers: [
    BillingService,
    BillingAlertService,
    BillingStateProcessor,
    BillingStateJob,
  ],
  exports: [BillingService, BillingAlertService],
})
export class BillingModule {}
