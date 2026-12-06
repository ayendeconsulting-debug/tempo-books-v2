import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';

// Entities
import { TaxCode } from '../entities/tax-code.entity';
import { TaxTransaction } from '../entities/tax-transaction.entity';
import { ClassifiedTransaction } from '../entities/classified-transaction.entity';
import { ClassificationRule } from '../entities/classification-rule.entity';
import { TransactionSplit } from '../entities/transaction-split.entity';
import { FiscalYear } from '../entities/fiscal-year.entity';
import { ImportBatch } from '../entities/import-batch.entity';
import { AuditLog } from '../entities/audit-log.entity';
import { Account } from '../entities/account.entity';
import { JournalEntry } from '../entities/journal-entry.entity';
import { JournalLine } from '../entities/journal-line.entity';
import { RawTransaction } from '../entities/raw-transaction.entity';
import { ArApRecord } from '../entities/ar-ap-record.entity';
import { Business } from '../entities/business.entity';
// Phase 29 - for document_count enrichment in classification.service
import { Document } from '../entities/document.entity';
// Phase 31 - Bulk Receipt Export
import { ReceiptExportJob } from '../entities/receipt-export-job.entity';
import { Subscription } from '../entities/subscription.entity';
import { AiUsageLog } from '../entities/ai-usage-log.entity';
import { ReceiptExportProcessor } from './receipt-export.processor';
import { RECEIPT_EXPORT_QUEUE } from './receipt-export.constants';
import { ReceiptExportService } from './services/receipt-export.service';
// Phase 9
import { ProvincialTaxConfig } from '../entities/provincial-tax-config.entity';
import { HstPeriod } from '../entities/hst-period.entity';

// Controllers
import { TaxController } from './controllers/tax.controller';
import { ClassificationController } from './controllers/classification.controller';
import { ReportsController } from './controllers/reports.controller';
import { ArApController } from './controllers/ar-ap.controller';
import { HstController } from './controllers/hst.controller';
import { ReceiptExportController } from './controllers/receipt-export.controller'; // Phase 31b.6

// Services
import { TaxService } from './services/tax.service';
import { ClassificationService } from './services/classification.service';
import { SplitTransactionService } from './services/split-transaction.service';
import { TransferService } from './services/transfer.service';
import { IncomeStatementService } from './services/income-statement.service';
import { BalanceSheetService } from './services/balance-sheet.service';
import { TrialBalanceService } from './services/trial-balance.service';
import { GeneralLedgerService } from './services/general-ledger.service';
import { ExportService } from './services/export.service';
import { ArApService } from './services/ar-ap.service';
import { SparklineService } from './services/sparkline.service';
import { HomeService } from './services/home.service'; // Phase 40.5c

// Phase 9
import { ProvinceConfigService } from './services/province-config.service';
import { HstPeriodService } from './services/hst-period.service';
import { ItcService } from './services/itc.service';
import { HstReportService } from './services/hst-report.service';
import { HstExportService } from './services/hst-export.service';

// Phase 10: Async PDF export
import { PdfJobsProcessor, PDF_JOBS_QUEUE } from '../reports/pdf-jobs.processor';
import { PdfJobsService } from '../reports/pdf-jobs.service';

import { GeneralAuditService } from './services/general-audit.service';
// Phase 11: Year-End PDF export (lives here to avoid circular dep with AiModule)
import { YearEndExportService } from '../ai/services/year-end-export.service';
// Phase 31b.4: AI + Documents modules (forwardRef breaks ReportsModule <-> AiModule cycle)
import { AiModule } from '../ai/ai.module';
import { DocumentsModule } from '../documents/documents.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TaxCode,
      TaxTransaction,
      ClassifiedTransaction,
      ClassificationRule,
      TransactionSplit,
      FiscalYear,
      ImportBatch,
      AuditLog,
      Account,
      JournalEntry,
      JournalLine,
      RawTransaction,
      ArApRecord,
      Business,
      Document, // Phase 29
      ReceiptExportJob, // Phase 31
      Subscription, // Phase 31 - plan gating in ReceiptExportService
      AiUsageLog, // Phase 31b.3 - AI cap preflight check
      // Phase 9
      ProvincialTaxConfig,
      HstPeriod,
    ]),
    BullModule.registerQueue({ name: PDF_JOBS_QUEUE }),
    BullModule.registerQueue({ name: RECEIPT_EXPORT_QUEUE }), // Phase 31
    forwardRef(() => AiModule), // Phase 31b.4 - ExtractorService for run() fan-out
    DocumentsModule, // Phase 31b.4 - DocumentsService for receipt fetch + zip upload
  ],
  controllers: [
    TaxController,
    ClassificationController,
    ReportsController,
    ArApController,
    HstController,
    ReceiptExportController, // Phase 31b.6
  ],
  providers: [
    TaxService,
    ClassificationService,
    SplitTransactionService, // Phase 14
    TransferService,         // Phase 14
    IncomeStatementService,
    BalanceSheetService,
    TrialBalanceService,
    GeneralLedgerService,
    ExportService,
    ArApService,
    SparklineService,
    HomeService, // Phase 40.5c
    // Phase 9
    ProvinceConfigService,
    HstPeriodService,
    ItcService,
    HstReportService,
    HstExportService,
    // Phase 10
    PdfJobsProcessor,
    PdfJobsService,
    // Phase 11
    YearEndExportService,
    GeneralAuditService,
    // Phase 31
    ReceiptExportProcessor,
    ReceiptExportService,
  ],
  exports: [
    // Phase 12: exported so PlaidModule can inject ClassificationService
    ClassificationService,
    SplitTransactionService, // Phase 14
    TransferService,         // Phase 14
    IncomeStatementService,
    BalanceSheetService,
    TrialBalanceService,
    GeneralLedgerService,
    // Phase 9
    ProvinceConfigService,
    HstPeriodService,
    ItcService,
    HstReportService,
    HstExportService,
    // Phase 10 – exported so AiModule can inject PdfJobsService
    PdfJobsService,
    // Phase 11
    YearEndExportService,
    GeneralAuditService,
    // Phase 31
    ReceiptExportService,
  ],
})
export class ReportsModule {}
