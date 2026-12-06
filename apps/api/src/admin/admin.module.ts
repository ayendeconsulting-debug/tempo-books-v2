import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Business } from '../entities/business.entity';
import { Subscription } from '../entities/subscription.entity';
import { RawTransaction } from '../entities/raw-transaction.entity';
import { ReferralPartner } from '../entities/referral-partner.entity';
import { ReferralEvent } from '../entities/referral-event.entity';
import { ReferralCommission } from '../entities/referral-commission.entity';
import { Account } from '../entities/account.entity';
import { JournalEntry } from '../entities/journal-entry.entity';
import { JournalLine } from '../entities/journal-line.entity';
import { ClassifiedTransaction } from '../entities/classified-transaction.entity';
import { VendorLibrary } from '../entities/vendor-library.entity';
import { MccCategoryMap } from '../entities/mcc-category-map.entity';
import { BusinessesModule } from '../businesses/businesses.module';
import { BillingModule } from '../billing/billing.module';
import { AdminController } from './admin.controller';
import { DemoController } from './demo.controller';
import { DemoGuard } from './demo.guard';
import { AdminService } from './admin.service';
import { AdminGuard } from './admin.guard';
import { InsightsController } from './insights.controller';
import { InsightsService } from './insights.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Business,
      Subscription,
      RawTransaction,
      ReferralPartner,
      ReferralEvent,
      ReferralCommission,
      Account,
      JournalEntry,
      JournalLine,
      ClassifiedTransaction,
      VendorLibrary,
      MccCategoryMap,
    ]),
    BusinessesModule,
    BillingModule,
  ],
  controllers: [AdminController, InsightsController, DemoController],
  providers: [AdminService, AdminGuard, InsightsService, DemoGuard],
})
export class AdminModule {}