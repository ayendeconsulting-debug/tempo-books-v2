import { Injectable } from '@nestjs/common';
import type {
  AccountantInviteProps, AiCapProps, CancelledProps, CheckoutReminderProps, CustomerInvoiceProps,
  PaymentFailedProps, ReadOnlyProps, ReceiptProps, UpcomingProps, WelcomeProps,
} from '@tempo/emails';
import { MailerService, type SendResult } from '../command-center/mailer.service';

/**
 * Account and billing emails (Phase 40.9). Thin, typed wrappers over
 * MailerService: every email renders on the shared layout from
 * packages/emails. There are no DB templates or inline HTML here.
 */
@Injectable()
export class EmailService {
  constructor(private readonly mailer: MailerService) {}

  get appUrl(): string {
    return this.mailer.appUrl();
  }

  sendWelcome(to: string, p: WelcomeProps): Promise<SendResult> {
    return this.mailer.send('welcome', to, p, { trigger: 'onboarding.completed' });
  }

  sendReceipt(to: string, p: ReceiptProps): Promise<SendResult> {
    return this.mailer.send('payment_receipt', to, p, { trigger: 'billing:invoice.paid' });
  }

  sendPaymentFailed(to: string, p: PaymentFailedProps): Promise<SendResult> {
    return this.mailer.send('payment_failed', to, p, { trigger: 'billing:payment_failed' });
  }

  sendReadOnly(to: string, p: ReadOnlyProps): Promise<SendResult> {
    return this.mailer.send('account_read_only', to, p, { trigger: 'billing:read_only' });
  }

  sendCancellationConfirmation(to: string, p: CancelledProps): Promise<SendResult> {
    return this.mailer.send('subscription_cancelled', to, p, { trigger: 'billing:cancelled' });
  }

  sendUpcomingPayment(to: string, p: UpcomingProps): Promise<SendResult> {
    return this.mailer.send('upcoming_payment', to, p, { trigger: 'billing:upcoming' });
  }

  sendAiCapWarning(to: string, p: AiCapProps): Promise<SendResult> {
    return this.mailer.send('ai_cap_warning', to, p, { trigger: 'ai.cap_warning' });
  }

  sendCheckoutReminder(to: string, p: CheckoutReminderProps, trigger = 'billing:checkout_expired'): Promise<SendResult> {
    return this.mailer.send('checkout_reminder', to, p, { trigger, unsubscribeCategory: 'tips' });
  }

  sendInvoice(to: string, p: CustomerInvoiceProps): Promise<SendResult> {
    return this.mailer.send('customer_invoice', to, p, {
      trigger: `invoice:${p.variant}`,
      onBehalfOf: p.businessName,
      from: `${p.businessName.replace(/[<>"]/g, '').slice(0, 60)} via Tempo Books <${this.mailer.defaultFrom().match(/<(.+)>/)?.[1] ?? 'noreply@gettempo.ca'}>`,
    });
  }

  sendAccountantInvite(to: string, p: AccountantInviteProps): Promise<SendResult> {
    return this.mailer.send('accountant_invite', to, p, { trigger: 'clerk:organization_invitation' });
  }

  sendLeadAcknowledgement(to: string, vars: { firstName: string }): Promise<SendResult> {
    return this.mailer.send('lead_acknowledgement', to, { firstName: vars.firstName || 'there', bookUrl: `${this.appUrl}/pricing` }, { trigger: 'lead.created' });
  }
}
