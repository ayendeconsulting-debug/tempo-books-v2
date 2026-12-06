import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job } from 'bullmq';
import { CampaignRecipient } from './campaign-recipient.entity';
import { Campaign } from './campaign.entity';
import { EmailTemplatesService } from './email-templates.service';
import { MailerService } from './mailer.service';

export interface CampaignEmailJobData {
  campaignId: string;
  recipientId: string;
  email: string;
  businessName: string;
  templateId: string;
  // Phase 25: per-campaign variable values entered in the campaign wizard
  templateVariables?: Record<string, string>;
}

@Processor('campaign-email')
export class CampaignEmailProcessor extends WorkerHost {
  private readonly logger = new Logger(CampaignEmailProcessor.name);

  constructor(
    @InjectRepository(CampaignRecipient)
    private readonly recipientRepo: Repository<CampaignRecipient>,
    @InjectRepository(Campaign)
    private readonly campaignRepo: Repository<Campaign>,
    private readonly templatesService: EmailTemplatesService,
    private readonly mailer: MailerService,
  ) {
    super();
  }

  async process(job: Job<CampaignEmailJobData>): Promise<void> {
    const { campaignId, recipientId, email, businessName, templateId, templateVariables } = job.data;

    try {
      const template = await this.templatesService.findSendable(templateId);
      const vars: Record<string, string> = {
        business_name: businessName,
        first_name:    businessName,
        ...(templateVariables ?? {}),
      };
      const result = await this.mailer.sendBlocks(template.name, email, { ...template, blocks: template.blocks! }, vars, {
        trigger: `campaign:${campaignId}`,
        unsubscribeCategory: template.category,
        bcc: template.category === 'partnership' ? ['partnership@gettempo.ca'] : undefined,
        meta: { campaign_id: campaignId },
      });
      if (result.status === 'sent') {
        await this.recipientRepo.update(recipientId, { status: 'sent', sent_at: new Date() });
      } else {
        await this.recipientRepo.update(recipientId, {
          status: 'failed',
          error_message: result.status === 'skipped_unsubscribed' ? 'CASL: recipient unsubscribed' : (result.error ?? result.status).substring(0, 490),
        });
      }
    } catch (err) {
      const msg = (err as Error).message ?? 'Unknown error';
      await this.recipientRepo.update(recipientId, { status: 'failed', error_message: msg.substring(0, 490) });
      this.logger.error(`Campaign email failed -> ${email}: ${msg}`);
    }

    await this.checkCampaignComplete(campaignId);
  }

  private async checkCampaignComplete(campaignId: string): Promise<void> {
    const pendingCount = await this.recipientRepo.count({
      where: { campaign_id: campaignId, status: 'pending' },
    });

    if (pendingCount === 0) {
      const sentCount = await this.recipientRepo.count({
        where: { campaign_id: campaignId, status: 'sent' },
      });
      if (sentCount > 0) {
        await this.campaignRepo.update(campaignId, {
          status:  'sent',
          sent_at: new Date(),
        });
        this.logger.log(`Campaign ${campaignId} marked as sent`);
      }
    }
  }
}
