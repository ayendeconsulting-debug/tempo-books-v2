import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { EmailTemplate } from './email-template.entity';
import { Campaign } from './campaign.entity';
import { CampaignRecipient } from './campaign-recipient.entity';
import { Lead } from './lead.entity';
import { AutomationRule } from './automation-rule.entity';
import { EmailSendLog } from './email-send-log.entity';
import { EmailPreferences } from './email-preferences.entity';
import { Subscription } from '../entities/subscription.entity';
import { Business } from '../entities/business.entity';
import { PlaidItem } from '../entities/plaid-item.entity';
import { EmailTemplatesService } from './email-templates.service';
import { EmailTemplatesController } from './email-templates.controller';
import { CampaignsService } from './campaigns.service';
import { CampaignsController, SegmentationController } from './campaigns.controller';
import { SegmentationService } from './segmentation.service';
import { CampaignEmailProcessor } from './campaign-email.processor';
import { LeadsService } from './leads.service';
import { AdminLeadsController, PublicLeadsController } from './leads.controller';
import { AutomationsService } from './automations.service';
import { AdminAutomationsController } from './automations.controller';
import { TemplateSeedService } from './template-seed.service';
import { EmailPreferencesService } from './email-preferences.service';
import { UnsubscribeController } from './unsubscribe.controller';
import { AdminGuard } from '../admin/admin.guard';
import { LeadEnrichmentService } from './lead-enrichment.service';
import { LeadEnrichmentProcessor } from './lead-enrichment.processor';
import { AiModule } from '../ai/ai.module';
import { MailerService } from './mailer.service';
import { EmailPreviewsService } from './email-previews.service';
import { EmailPreviewsController } from './email-previews.controller';
import { ClerkAdminLookup } from '../admin/console/clerk-admin';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      EmailTemplate,
      Campaign,
      CampaignRecipient,
      Lead,
      AutomationRule,
      EmailSendLog,
      EmailPreferences,
      Subscription,
      Business,
      PlaidItem,
    ]),
    BullModule.registerQueue({ name: 'campaign-email' }),
    BullModule.registerQueue({ name: 'lead-enrichment' }),
    AiModule,
  ],
  controllers: [
    EmailTemplatesController,
    EmailPreviewsController,
    CampaignsController,
    SegmentationController,
    AdminLeadsController,
    PublicLeadsController,
    AdminAutomationsController,
    UnsubscribeController,
  ],
  providers: [
    MailerService,
    EmailPreviewsService,
    ClerkAdminLookup,
    EmailTemplatesService,
    CampaignsService,
    SegmentationService,
    CampaignEmailProcessor,
    LeadsService,
    AutomationsService,
    TemplateSeedService,
    EmailPreferencesService,
    AdminGuard,
    LeadEnrichmentService,
    LeadEnrichmentProcessor,
  ],
  exports: [
    MailerService,
    ClerkAdminLookup,
    CampaignsService,
    EmailTemplatesService,
    SegmentationService,
    LeadsService,
    AutomationsService,
    EmailPreferencesService,
    LeadEnrichmentService,
  ],
})
export class CommandCenterModule {}