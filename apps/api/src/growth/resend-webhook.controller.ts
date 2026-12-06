import { BadRequestException, Controller, HttpCode, HttpStatus, Logger, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { DataSource } from 'typeorm';
import { Webhook } from 'svix';
import { Public } from '../auth/public.decorator';
import { ContactsService } from './contacts.service';
import { GrowthBus } from './growth-bus';
import { IntegrationsService } from '../integrations/integrations.service';

interface ResendEvent {
  type: string;
  created_at?: string;
  data: { email_id?: string; to?: string[] | string; bounce?: { type?: string; subType?: string; message?: string } };
}

/** Resend event -> email_send_log column. */
const STAMP: Record<string, string> = {
  'email.delivered': 'delivered_at',
  'email.opened': 'opened_at',
  'email.clicked': 'clicked_at',
  'email.bounced': 'bounced_at',
  'email.complained': 'complained_at',
};

/**
 * Phase 40.9 B — results from Resend (delivered, opened, clicked, bounced,
 * complained), verified with the svix signature Resend signs with. Hard
 * bounces and spam complaints suppress the contact for all marketing.
 * Secret: Integrations page (Resend webhook signing secret), or RESEND_WEBHOOK_SECRET env.
 */
@Controller('webhooks')
export class ResendWebhookController {
  private readonly logger = new Logger(ResendWebhookController.name);

  constructor(
    private readonly integrations: IntegrationsService,
    private readonly dataSource: DataSource,
    private readonly contacts: ContactsService,
    private readonly bus: GrowthBus,
  ) {}

  @Public()
  @Post('resend')
  @HttpCode(HttpStatus.OK)
  async handle(@Req() req: Request & { rawBody?: Buffer }): Promise<{ received: boolean }> {
    const secret = (await this.integrations.get('resend_webhook_secret')) ?? '';
    if (!secret) throw new BadRequestException('Resend webhook is not configured');
    const headers = {
      'svix-id': req.headers['svix-id'] as string,
      'svix-timestamp': req.headers['svix-timestamp'] as string,
      'svix-signature': req.headers['svix-signature'] as string,
    };
    if (!headers['svix-id'] || !headers['svix-timestamp'] || !headers['svix-signature']) throw new BadRequestException('Missing signature headers');
    let evt: ResendEvent;
    try {
      evt = new Webhook(secret).verify(req.rawBody ?? Buffer.from(''), headers) as ResendEvent;
    } catch {
      throw new BadRequestException('Invalid webhook signature');
    }
    await this.apply(evt);
    return { received: true };
  }

  async apply(evt: ResendEvent): Promise<void> {
    const col = STAMP[evt.type];
    const id = evt.data?.email_id;
    if (col && id) {
      // First time only, so "opened" means first open.
      await this.dataSource.query(`UPDATE email_send_log SET ${col} = COALESCE(${col}, now()) WHERE resend_id = $1`, [id]);
    }
    const to = Array.isArray(evt.data?.to) ? evt.data.to[0] : evt.data?.to;
    if (!to) return;
    if (evt.type === 'email.bounced') {
      const transient = (evt.data.bounce?.type ?? '').toLowerCase() === 'transient';
      if (!transient) {
        await this.contacts.markBounced(to, false);
        this.logger.log(`Hard bounce: suppressed ${to}`);
      }
    } else if (evt.type === 'email.complained') {
      await this.contacts.markBounced(to, true);
      this.bus.emit('contact.unsubscribed', { email: to, reason: 'spam complaint' });
    }
  }
}
