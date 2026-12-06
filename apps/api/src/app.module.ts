import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Subscription } from './entities/subscription.entity';
import { BillingGuard } from './billing/billing.guard';
import { PlanGuard } from './billing/plan.guard';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { AccountingModule } from './accounting/accounting.module';
import { PlaidModule } from './plaid/plaid.module';
import { ReportsModule } from './reports/reports.module';
import { AiModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { BusinessesModule } from './businesses/businesses.module';
import { InvoiceModule } from './invoice/invoice.module';
import { AdminModule } from './admin/admin.module';
import { RecurringModule } from './recurring/recurring.module';
import { DocumentsModule } from './documents/documents.module';
import { CurrencyModule } from './currency/currency.module';
import { FreelancerModule } from './freelancer/freelancer.module';
import { PersonalModule } from './personal/personal.module';
import { LegalModule } from './legal/legal.module';
import { TeamModule } from './team/team.module';
import { AutopilotModule } from './autopilot/autopilot.module';
import { BillingModule } from './billing/billing.module';
import { FiscalYearModule } from './fiscal-year/fiscal-year.module';
import { CcaModule } from './cca/cca.module';
import { VehicleModule } from './vehicle/vehicle.module';
import { CommandCenterModule } from './command-center/command-center.module';
import { GrowthBusModule } from './growth/growth-bus';
import { GrowthModule } from './growth/growth.module';
import { IntegrationsCoreModule } from './integrations/integrations-core.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { ReferralsModule } from './referrals/referrals.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ImportModule } from './import/import.module';
import { SmartMatchModule } from './smart-match/smart-match.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { RolesGuard } from './auth/roles.guard';
import { LegalAcceptanceGuard } from './legal/legal-acceptance.guard';
import { HealthController } from './health.controller';

function getRedisBullMQConnection() {
  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    const url = new URL(redisUrl);
    return {
      host: url.hostname,
      port: parseInt(url.port, 10) || 6379,
      password: url.password || undefined,
      username: url.username !== 'default' ? url.username : undefined,
      tls: url.protocol === 'rediss:' ? {} : undefined,
    };
  }
  return {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
  };
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    TypeOrmModule.forFeature([Subscription]),
    BullModule.forRoot({ connection: getRedisBullMQConnection() }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
    AuthModule,
    BusinessesModule,
    CurrencyModule,
    AccountingModule,
    PlaidModule,
    ReportsModule,
    AiModule,
    InvoiceModule,
    RecurringModule,
    AdminModule,
    DocumentsModule,
    FreelancerModule,
    PersonalModule,
    LegalModule,
    BillingModule,
    TeamModule,
    AutopilotModule,
    FiscalYearModule,
    CcaModule,
    VehicleModule,
    IntegrationsCoreModule,
    GrowthBusModule,
    CommandCenterModule,
    GrowthModule,
    IntegrationsModule,
    WebhooksModule,
    ReferralsModule,
    NotificationsModule,
    ImportModule,
    SmartMatchModule,
    OnboardingModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: LegalAcceptanceGuard },
    // Phase 40.3: after auth, so req.user is set. Read-only state, then plan features.
    { provide: APP_GUARD, useClass: BillingGuard },
    { provide: APP_GUARD, useClass: PlanGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
