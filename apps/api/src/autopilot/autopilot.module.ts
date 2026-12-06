import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { RawTransaction } from '../entities/raw-transaction.entity';
import { Account } from '../entities/account.entity';
import { Business } from '../entities/business.entity';
import { Subscription } from '../entities/subscription.entity';
import { MerchantMemory } from '../entities/merchant-memory.entity';
import { AutopilotRule } from '../entities/autopilot-rule.entity';
import { AutopilotEvent } from '../entities/autopilot-event.entity';
import { VendorLibrary } from '../entities/vendor-library.entity';
import { BudgetCategory } from '../entities/budget-category.entity';
import { ClassifiedTransaction } from '../entities/classified-transaction.entity';
import { Invoice } from '../entities/invoice.entity';
import { PlaidAccount } from '../entities/plaid-account.entity';
import { TaxCode } from '../entities/tax-code.entity';
import { AiModule } from '../ai/ai.module';
import { ReportsModule } from '../reports/reports.module';
import { InvoiceModule } from '../invoice/invoice.module';
import { SmartMatchModule } from '../smart-match/smart-match.module';
import { AutopilotService } from './autopilot.service';
import { AutopilotRulesService } from './autopilot-rules.service';
import { AutopilotAiService } from './autopilot-ai.service';
import { BankLinkService } from './bank-link.service';
import { AutopilotController, AutopilotAdminController } from './autopilot.controller';
import { AutopilotProcessor } from './autopilot.processor';
import { AUTOPILOT_WEEKLY_QUEUE, AutopilotWeeklyJob, AutopilotWeeklyProcessor } from './autopilot-weekly.processor';
import { CommandCenterModule } from '../command-center/command-center.module';

/** Phase 40.8 — Autopilot: one engine that sorts, posts and learns. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      RawTransaction, Account, Business, Subscription, MerchantMemory, AutopilotRule, AutopilotEvent,
      VendorLibrary, BudgetCategory, ClassifiedTransaction, Invoice, PlaidAccount, TaxCode,
    ]),
    BullModule.registerQueue({ name: 'smart-match-batch' }),
    BullModule.registerQueue({ name: AUTOPILOT_WEEKLY_QUEUE }),
    CommandCenterModule,
    AiModule,
    ReportsModule,
    InvoiceModule,
    SmartMatchModule,
  ],
  controllers: [AutopilotController, AutopilotAdminController],
  providers: [AutopilotService, AutopilotRulesService, AutopilotAiService, BankLinkService, AutopilotProcessor, AutopilotWeeklyProcessor, AutopilotWeeklyJob],
  exports: [AutopilotService, BankLinkService],
})
export class AutopilotModule {}
