import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import {
  EMAILS, renderBlocks, renderEmail, type Block, type Brand, type EmailId, type EmailProps, type RenderedEmail, type Vars,
} from '@tempo/emails';
import { EmailSendLog } from './email-send-log.entity';
import { EmailPreferencesService } from './email-preferences.service';
import { generateToken, type UnsubscribeCategory } from './unsubscribe.helper';

export interface SendOptions {
  /** Where the send came from, for the log (e.g. "billing:payment_failed"). */
  trigger: string;
  from?: string;
  replyTo?: string;
  cc?: string[];
  bcc?: string[];
  /** Marketing only: which unsubscribe bucket this belongs to. */
  unsubscribeCategory?: UnsubscribeCategory;
  reason?: string;
  onBehalfOf?: string;
  /** Extra fields saved on the log row (campaign, journey, step...). */
  meta?: Partial<Pick<EmailSendLog, 'campaign_id' | 'journey_id' | 'journey_step_id' | 'contact_id' | 'variant'>>;
}

export interface SendResult {
  status: 'sent' | 'failed' | 'skipped_unsubscribed' | 'skipped_no_key';
  resendId?: string | null;
  logId?: string;
  error?: string;
}

/**
 * Phase 40.9 — the one send path for every email Tempo sends. Renders on
 * the shared layout (html + plain text), adds CASL unsubscribe links and
 * one-click List-Unsubscribe headers to marketing, skips unsubscribed
 * people for marketing only (transactional is never blocked), and logs
 * every attempt to email_send_log (Resend id kept for webhook results).
 */
@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private readonly resend: Resend | null;

  constructor(
    @InjectRepository(EmailSendLog) private readonly logRepo: Repository<EmailSendLog>,
    private readonly prefs: EmailPreferencesService,
    private readonly config: ConfigService,
  ) {
    const key = this.config.get<string>('RESEND_API_KEY');
    this.resend = key ? new Resend(key) : null;
  }

  /** Public web app URL (first FRONTEND_URL entry). */
  appUrl(): string {
    const raw = process.env.FRONTEND_URL?.split(',')[0]?.trim() || this.config.get<string>('APP_URL') || 'https://gettempo.ca';
    return raw.replace(/\/$/, '');
  }

  adminUrl(): string {
    return (process.env.ADMIN_URL?.split(',')[0]?.trim() || 'https://admin.gettempo.ca').replace(/\/$/, '');
  }

  brand(): Partial<Brand> {
    return {
      appUrl: this.appUrl(),
      assetUrl: this.config.get<string>('EMAIL_ASSET_URL') || this.appUrl(),
      address: this.config.get<string>('BUSINESS_ADDRESS') || undefined,
    };
  }

  defaultFrom(): string {
    const from = this.config.get<string>('EMAIL_FROM') ?? 'noreply@gettempo.ca';
    return from.includes('<') ? from : `Tempo Books <${from}>`;
  }

  unsubscribeLinks(email: string, category: UnsubscribeCategory) {
    const secret = this.config.get<string>('UNSUBSCRIBE_SECRET') ?? '';
    const token = encodeURIComponent(generateToken(email, secret));
    const base = this.appUrl();
    return {
      page: `${base}/unsubscribe?token=${token}`,
      oneClick: `${base}/api/public/unsubscribe/one-click?token=${token}&c=${category}`,
    };
  }

  /** Render a code-defined email (no send). */
  render<K extends EmailId>(id: K, props: EmailProps<K>, to: string, opts: Pick<SendOptions, 'unsubscribeCategory' | 'reason' | 'onBehalfOf'> = {}): Promise<RenderedEmail> {
    const links = opts.unsubscribeCategory ? this.unsubscribeLinks(to, opts.unsubscribeCategory) : null;
    return renderEmail(id, props, {
      brand: this.brand(),
      unsubscribeUrl: links?.page,
      reason: opts.reason,
      onBehalfOf: opts.onBehalfOf,
    });
  }

  /** Send a code-defined email on the shared layout. */
  async send<K extends EmailId>(id: K, to: string, props: EmailProps<K>, opts: SendOptions): Promise<SendResult> {
    let rendered: RenderedEmail;
    try {
      const isMarketing = EMAILS[id].category === 'marketing';
      const category = opts.unsubscribeCategory ?? (isMarketing ? 'tips' : undefined);
      rendered = await this.render(id, props, to, { ...opts, unsubscribeCategory: category });
      return this.deliver(to, id, rendered, { ...opts, unsubscribeCategory: category });
    } catch (err) {
      this.logger.error(`Render failed: ${id} -> ${to}: ${(err as Error).message}`);
      return this.log(to, id, `(${id})`, opts, 'failed', null, (err as Error).message);
    }
  }

  /** Send an admin-written block template (marketing) on the shared layout. */
  async sendBlocks(
    templateName: string,
    to: string,
    t: { subject: string; preview?: string | null; blocks: Block[]; from_email?: string | null; from_name?: string | null },
    vars: Vars,
    opts: SendOptions & { unsubscribeCategory: UnsubscribeCategory },
  ): Promise<SendResult> {
    const links = this.unsubscribeLinks(to, opts.unsubscribeCategory);
    const rendered = await renderBlocks(
      { subject: t.subject, preview: t.preview ?? undefined, blocks: t.blocks, vars: { app_url: this.appUrl(), ...vars } },
      { brand: this.brand(), unsubscribeUrl: links.page, reason: opts.reason },
    );
    const from = opts.from ?? (t.from_email ? `${t.from_name || 'Tempo Books'} <${t.from_email}>` : undefined);
    return this.deliver(to, templateName, rendered, { ...opts, from });
  }

  /**
   * Forward an email already rendered elsewhere (only Clerk templates we
   * don't have a layout for). Transactional, logged like every send.
   */
  async sendRaw(to: string, subject: string, html: string, text: string | undefined, trigger: string): Promise<SendResult> {
    return this.deliver(to, trigger.replace(/^clerk:/, 'clerk_'), { subject, preview: '', html, text: text ?? '', category: 'transactional' }, { trigger });
  }

  private async deliver(to: string, templateName: string, r: RenderedEmail, opts: SendOptions): Promise<SendResult> {
    const marketing = r.category === 'marketing';
    if (marketing) {
      const cat = opts.unsubscribeCategory ?? 'tips';
      if (await this.prefs.isUnsubscribed(to, cat)) {
        return this.log(to, templateName, r.subject, opts, 'skipped_unsubscribed', null);
      }
    }
    if (!this.resend) {
      this.logger.warn(`RESEND_API_KEY not set - not sending ${templateName} -> ${to}`);
      return this.log(to, templateName, r.subject, opts, 'failed', null, 'RESEND_API_KEY not set', 'skipped_no_key');
    }

    const headers: Record<string, string> = {};
    if (marketing) {
      const links = this.unsubscribeLinks(to, opts.unsubscribeCategory ?? 'tips');
      headers['List-Unsubscribe'] = `<${links.oneClick}>, <mailto:unsubscribe@gettempo.ca?subject=unsubscribe>`;
      headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    }

    try {
      const res = await this.resend.emails.send({
        from: opts.from ?? this.defaultFrom(),
        to,
        subject: r.subject,
        html: r.html,
        text: r.text,
        replyTo: opts.replyTo,
        cc: opts.cc,
        bcc: opts.bcc,
        headers: Object.keys(headers).length ? headers : undefined,
        tags: [{ name: 'template', value: templateName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 256) }, { name: 'category', value: r.category }],
      });
      if ((res as any).error) throw new Error((res as any).error.message ?? 'Resend error');
      const resendId = (res as any).data?.id ?? null;
      this.logger.log(`Email sent: ${templateName} -> ${to}`);
      return this.log(to, templateName, r.subject, opts, 'sent', resendId);
    } catch (err) {
      this.logger.error(`Email failed: ${templateName} -> ${to}: ${(err as Error).message}`);
      return this.log(to, templateName, r.subject, opts, 'failed', null, (err as Error).message);
    }
  }

  private async log(
    to: string, templateName: string, subject: string, opts: SendOptions,
    status: EmailSendLog['status'], resendId: string | null, error?: string, resultStatus?: SendResult['status'],
  ): Promise<SendResult> {
    let logId: string | undefined;
    try {
      const row = await this.logRepo.save(this.logRepo.create({
        to_email: to.toLowerCase().trim(),
        template_name: templateName.slice(0, 100),
        subject: subject.slice(0, 255),
        trigger: opts.trigger.slice(0, 100),
        status,
        resend_id: resendId,
        error_message: error ? error.slice(0, 490) : null,
        ...(opts.meta ?? {}),
      }));
      logId = row.id;
    } catch (e) {
      this.logger.error(`Could not write email log: ${(e as Error).message}`);
    }
    return { status: resultStatus ?? (status as SendResult['status']), resendId, logId, error };
  }
}
