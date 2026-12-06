import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Job, Queue } from 'bullmq';
import { CampaignRecipient } from './campaign-recipient.entity';
import { Campaign } from './campaign.entity';
import { EmailTemplatesService } from './email-templates.service';
import { MailerService } from './mailer.service';
import { ContactsService, effectiveConsent } from '../growth/contacts.service';
import { GrowthGateService } from '../growth/growth-gate.service';

export interface CampaignEmailJobData {
  campaignId: string;
  recipientId: string;
  email: string;
  businessName: string;
  templateId: string;
  templateVariables?: Record<string, string>;
  /** Phase 40.9 subject test variant. */
  variant?: 'a' | 'b' | null;
}

/**
 * One campaign email. Phase 40.9: every marketing send passes the growth
 * gate first: no consent / unsubscribed / bounced = skipped (never sent);
 * paused, the 3-day gap, the daily cap or quiet hours = retried later.
 */
@Processor('campaign-email')
export class CampaignEmailProcessor extends WorkerHost {
  private readonly logger = new Logger(CampaignEmailProcessor.name);

  constructor(
    @InjectRepository(CampaignRecipient) private readonly recipientRepo: Repository<CampaignRecipient>,
    @InjectRepository(Campaign) private readonly campaignRepo: Repository<Campaign>,
    @InjectQueue('campaign-email') private readonly queue: Queue,
    private readonly templatesService: EmailTemplatesService,
    private readonly mailer: MailerService,
    private readonly contacts: ContactsService,
    private readonly gate: GrowthGateService,
  ) {
    super();
  }

  async process(job: Job<CampaignEmailJobData>): Promise<void> {
    const { campaignId, recipientId, email, businessName, templateId, templateVariables, variant } = job.data;

    const campaign = await this.campaignRepo.findOne({ where: { id: campaignId } });
    if (!campaign || campaign.status === 'cancelled') {
      await this.recipientRepo.update(recipientId, { status: 'skipped', error_message: 'campaign cancelled' });
      return;
    }

    try {
      const template = await this.templatesService.findSendable(templateId);
      const contact = (await this.contacts.findByEmail(email)) ?? (await this.contacts.upsert({ email }));
      // Partnership notes to cold contacts follow the cold-outreach rules.
      const kind = template.category === 'cold' || (template.category === 'partnership' && effectiveConsent(contact) === 'cold') ? 'cold' : 'marketing';
      const g = await this.gate.check(contact, kind);
      if (!g.ok && g.stop) {
        await this.recipientRepo.update(recipientId, { status: 'skipped', error_message: `CASL: ${g.reason ?? 'blocked'}` });
        await this.checkCampaignComplete(campaignId);
        return;
      }
      if (!g.ok) {
        await this.queue.add('send-email', job.data, { delay: Math.max(1000, (g.retryAt?.getTime() ?? Date.now() + 3_600_000) - Date.now()), attempts: 2, backoff: { type: 'fixed', delay: 5000 }, removeOnComplete: 1000, removeOnFail: 1000 });
        return;
      }

      const subject = variant === 'b' && campaign.subject_b ? campaign.subject_b : template.subject;
      const vars: Record<string, string> = {
        business_name: businessName,
        first_name: contact.first_name || businessName || 'there',
        company: contact.company ?? businessName ?? '',
        ...(templateVariables ?? {}),
      };
      const result = await this.mailer.sendBlocks(template.name, email, { ...template, subject, blocks: template.blocks! }, vars, {
        trigger: `campaign:${campaignId}`,
        unsubscribeCategory: template.category,
        bcc: template.category === 'partnership' ? ['partnership@gettempo.ca'] : undefined,
        meta: { campaign_id: campaignId, contact_id: contact.id, variant: variant ?? null },
      });
      if (result.status === 'sent') {
        await this.recipientRepo.update(recipientId, { status: 'sent', sent_at: new Date() });
        await this.contacts.touchMarketing(contact.id);
      } else if (result.status === 'skipped_unsubscribed') {
        await this.recipientRepo.update(recipientId, { status: 'skipped', error_message: 'CASL: recipient unsubscribed' });
      } else {
        await this.recipientRepo.update(recipientId, { status: 'failed', error_message: (result.error ?? result.status).substring(0, 490) });
      }
    } catch (err) {
      const msg = (err as Error).message ?? 'Unknown error';
      await this.recipientRepo.update(recipientId, { status: 'failed', error_message: msg.substring(0, 490) });
      this.logger.error(`Campaign email failed -> ${email}: ${msg}`);
    }

    await this.checkCampaignComplete(campaignId);
  }

  private async checkCampaignComplete(campaignId: string): Promise<void> {
    const open = await this.recipientRepo.count({ where: { campaign_id: campaignId, status: In(['pending', 'held']) } });
    if (open > 0) return;
    const c = await this.campaignRepo.findOne({ where: { id: campaignId } });
    if (!c || c.status !== 'sending') return; // recurring and testing campaigns manage their own status
    await this.campaignRepo.update(campaignId, { status: 'sent', sent_at: new Date() });
    this.logger.log(`Campaign ${campaignId} marked as sent`);
  }
}
