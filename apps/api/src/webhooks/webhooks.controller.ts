import {
  Controller, Post, Req, HttpCode, HttpStatus,
  BadRequestException, Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { Webhook } from 'svix';
import { Public } from '../auth/public.decorator';
import { AutomationsService } from '../command-center/automations.service';
import { MailerService } from '../command-center/mailer.service';

interface ClerkEmailAddress {
  email_address: string;
  id: string;
}

interface ClerkUserCreatedData {
  id: string;
  email_addresses: ClerkEmailAddress[];
  first_name: string | null;
  last_name: string | null;
}

/** Clerk email.created payload (only the fields we use). */
interface ClerkEmailData {
  slug?: string;
  to_email_address?: string;
  subject?: string;
  body?: string;
  body_plain?: string;
  delivered_by_clerk?: boolean;
  data?: Record<string, any>;
}

interface ClerkWebhookEvent {
  type: string;
  data: ClerkUserCreatedData;
}

@Controller('webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);
  private readonly wh: Webhook;
  private readonly adminEmail: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly automationsService: AutomationsService,
    private readonly mailer: MailerService,
  ) {
    const secret = this.configService.get<string>('CLERK_WEBHOOK_SECRET') ?? '';
    this.wh = new Webhook(secret);
    this.adminEmail =
      this.configService.get<string>('ADMIN_EMAIL') ?? 'admin@gettempo.ca';
  }

  /**
   * POST /webhooks/clerk
   * Public — secured by svix signature verification only.
   * Handles Clerk user lifecycle events.
   */
  @Public()
  @Post('clerk')
  @HttpCode(HttpStatus.OK)
  async handleClerkWebhook(
    @Req() req: Request & { rawBody?: Buffer },
  ): Promise<{ received: boolean }> {
    const svixId        = req.headers['svix-id']        as string | undefined;
    const svixTimestamp = req.headers['svix-timestamp'] as string | undefined;
    const svixSignature = req.headers['svix-signature'] as string | undefined;

    if (!svixId || !svixTimestamp || !svixSignature) {
      throw new BadRequestException('Missing svix signature headers');
    }

    let evt: ClerkWebhookEvent;
    try {
      evt = this.wh.verify(req.rawBody ?? Buffer.from(''), {
        'svix-id':        svixId,
        'svix-timestamp': svixTimestamp,
        'svix-signature': svixSignature,
      }) as ClerkWebhookEvent;
    } catch (err) {
      this.logger.warn(
        `Clerk webhook signature verification failed: ${(err as Error).message}`,
      );
      throw new BadRequestException('Invalid webhook signature');
    }

    if (evt.type === 'user.created') {
      await this.handleUserCreated(evt.data);
    } else if (evt.type === 'email.created') {
      await this.handleClerkEmail(evt.data as unknown as ClerkEmailData);
    }

    return { received: true };
  }

  // ── user.created ──────────────────────────────────────────────────────────
  private async handleUserCreated(data: ClerkUserCreatedData): Promise<void> {
    const email     = data.email_addresses?.[0]?.email_address ?? '';
    const firstName = data.first_name ?? '';
    const lastName  = data.last_name  ?? '';
    const fullName  = [firstName, lastName].filter(Boolean).join(' ');

    if (!email) {
      this.logger.warn('user.created event received with no email — skipping');
      return;
    }

    this.logger.log(`New signup: ${fullName} (${email})`);

    // 1 ── Fire automation rules (e.g. signup_welcome template if configured)
    try {
      await this.automationsService.fireRules('user.created', {
        email,
        first_name:    firstName,
        last_name:     lastName,
        business_name: fullName,
      });
    } catch (err) {
      this.logger.error(
        `Automation rules failed for user.created (${email}): ${(err as Error).message}`,
      );
    }

    // 2 ── Admin alert, always sent (shared layout)
    await this.mailer.send('admin_signup_alert', this.adminEmail, {
      name: fullName,
      email,
      signedUpAt: new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' }) + ' ET',
      adminUrl: `${this.mailer.adminUrl()}/customers/users`,
    }, { trigger: 'clerk:user.created' });
  }

  /**
   * Phase 40.9 — Clerk emails on our layout. When "Delivered by Clerk" is
   * turned off for a Clerk email template, Clerk sends email.created and
   * we deliver it. Known templates use the shared layout; anything else is
   * forwarded exactly as Clerk rendered it so nothing is ever lost.
   */
  private async handleClerkEmail(d: ClerkEmailData): Promise<void> {
    if (d.delivered_by_clerk !== false) return; // Clerk already sent it
    const to = d.to_email_address;
    if (!to) return;
    const data = d.data ?? {};
    const slug = d.slug ?? '';
    const purpose: Record<string, string> = {
      verification_code: 'confirm your email address',
      sign_in_code: 'sign in to Tempo Books',
      sign_up_code: 'finish signing up for Tempo Books',
      reset_password_code: 'reset your password',
    };
    if (data.otp_code && (slug in purpose || slug.endsWith('_code'))) {
      await this.mailer.send('verification_code', to, {
        code: String(data.otp_code),
        purpose: purpose[slug] ?? 'continue in Tempo Books',
      }, { trigger: `clerk:${slug}` });
      return;
    }
    if (slug === 'organization_invitation' && data.action_url) {
      const role = String(data.invitation?.public_metadata?.role_label ?? data.role ?? '').toLowerCase();
      await this.mailer.send('accountant_invite', to, {
        inviterName: data.inviter_name || 'The owner',
        businessName: data.org?.name || data.organization?.name || 'their business',
        roleLabel: role.includes('view') ? 'a viewer' : 'their accountant',
        acceptUrl: String(data.action_url),
      }, { trigger: 'clerk:organization_invitation' });
      return;
    }
    await this.mailer.sendRaw(to, d.subject ?? 'Tempo Books', d.body ?? '', d.body_plain ?? undefined, `clerk:${slug || 'email'}`);
  }

}
