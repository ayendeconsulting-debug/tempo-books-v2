import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { Subscription } from '../entities/subscription.entity';
import { AiUsageLog } from '../entities/ai-usage-log.entity';
import { BillingService } from './billing.service';
import { BillingAlertService } from './billing-alert.service';
import { BillingController } from './billing.controller';
import { TrialMonitorProcessor, TRIAL_MONITOR_QUEUE } from './trial-monitor.processor';
import { TrialMonitorJob } from './trial-monitor.job';
import { EmailModule } from '../email/email.module';
import { ReferralsModule } from '../referrals/referrals.module';
import { BusinessesModule } from '../businesses/businesses.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlaidModule } from '../plaid/plaid.module';
import { APP_GUARD } from '@nestjs/core';
import { BillingGuard } from './billing.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Subscription,
      AiUsageLog,
    ]),
    BullModule.registerQueue(
      { name: TRIAL_MONITOR_QUEUE },
    ),
    EmailModule,
    ReferralsModule,
    BusinessesModule,
    NotificationsModule,
    // Phase 27.2 A-5: PlaidService.disconnectItem used on archive.
    PlaidModule,
  ],
  controllers: [BillingController],
  providers: [
    BillingService,
    BillingAlertService,
    TrialMonitorProcessor,
    TrialMonitorJob,
    // Phase 27.2 A-4: register BillingGuard globally via APP_GUARD
    {
      provide: APP_GUARD,
      useClass: BillingGuard,
    },
  ],
  exports: [BillingService, BillingAlertService],
})
export class BillingModule {}
