import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { BullModule } from '@nestjs/bullmq';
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
import { AdminAuditLog } from '../entities/admin-audit-log.entity';
import { TeamModule } from '../team/team.module';
import { AdminConsoleController } from './console/console.controller';
import { AdminConsoleService, ADMIN_WATCHED_QUEUES } from './console/console.service';
import { ClerkAdminLookup } from './console/clerk-admin';
import { AdminAuditInterceptor } from './console/admin-audit.interceptor';
import { RecentErrorsInterceptor } from './console/recent-errors';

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
      AdminAuditLog,
    ]),
    // Phase 40.7: System page reads job counts from every queue.
    BullModule.registerQueue(...ADMIN_WATCHED_QUEUES.map((name) => ({ name }))),
    TeamModule,
    BusinessesModule,
    BillingModule,
  ],
  controllers: [AdminController, InsightsController, DemoController, AdminConsoleController],
  providers: [
    AdminService,
    AdminGuard,
    InsightsService,
    DemoGuard,
    AdminConsoleService,
    ClerkAdminLookup,
    // Phase 40.7: global, but they only act on admin requests / 5xx errors.
    { provide: APP_INTERCEPTOR, useClass: AdminAuditInterceptor },
    { provide: APP_INTERCEPTOR, useClass: RecentErrorsInterceptor },
  ],
})
export class AdminModule {}