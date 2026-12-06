import * as React from 'react';
import { render } from '@react-email/render';
import { Blocks, fillVars, type Block, type Vars } from './blocks';
import { DEFAULT_BRAND, Layout, type Brand, type EmailCategory, type LayoutContext } from './layout';
import type { EmailDef } from './types';
import * as account from './templates/account';
import * as billing from './templates/billing';
import * as invoice from './templates/invoice';
import * as partners from './templates/partners';
import * as internal from './templates/internal';

export * from './blocks';
export * from './starter';
export { DEFAULT_BRAND } from './layout';
export type { Brand, EmailCategory, LayoutContext } from './layout';
export type { EmailDef } from './types';
export type * from './templates/account';
export type * from './templates/billing';
export type * from './templates/invoice';
export type * from './templates/partners';
export type * from './templates/internal';

/** Every code-defined email, by id. */
export const EMAILS = {
  welcome: account.welcome,
  accountant_invite: account.accountantInvite,
  verification_code: account.verificationCode,
  autopilot_weekly: account.autopilotWeekly,
  lead_acknowledgement: account.leadAcknowledgement,
  setup_nudge: account.setupNudge,
  payment_receipt: billing.paymentReceipt,
  payment_failed: billing.paymentFailed,
  account_read_only: billing.accountReadOnly,
  subscription_cancelled: billing.subscriptionCancelled,
  upcoming_payment: billing.upcomingPayment,
  ai_cap_warning: billing.aiCapWarning,
  refund_processed: billing.refundProcessed,
  checkout_reminder: billing.checkoutReminder,
  customer_invoice: invoice.customerInvoice,
  partner_dashboard_link: partners.partnerDashboardLink,
  partner_welcome: partners.partnerWelcome,
  partner_referral_signed_up: partners.partnerReferralSignedUp,
  partner_monthly_statement: partners.partnerMonthlyStatement,
  referral_credit_earned: partners.referralCreditEarned,
  admin_signup_alert: internal.adminSignupAlert,
  admin_hot_lead_alert: internal.adminHotLeadAlert,
  admin_partner_application: internal.adminPartnerApplication,
} as const;

export type EmailId = keyof typeof EMAILS;
export type EmailProps<K extends EmailId> = (typeof EMAILS)[K] extends EmailDef<infer P> ? P : never;

export interface RenderOptions {
  brand?: Partial<Brand>;
  unsubscribeUrl?: string;
  preferencesUrl?: string;
  reason?: string;
  onBehalfOf?: string;
}

export interface RenderedEmail {
  subject: string;
  preview: string;
  html: string;
  text: string;
  category: EmailCategory;
}

function ctxFor(category: EmailCategory, o: RenderOptions, fallbackReason?: string): LayoutContext {
  return {
    brand: { ...DEFAULT_BRAND, ...(o.brand ?? {}) },
    category,
    unsubscribeUrl: o.unsubscribeUrl,
    preferencesUrl: o.preferencesUrl,
    reason: o.reason ?? fallbackReason,
    onBehalfOf: o.onBehalfOf,
  };
}

async function finish(el: React.ReactElement, subject: string, preview: string, category: EmailCategory): Promise<RenderedEmail> {
  const html = await render(el);
  const text = await render(el, { plainText: true });
  return { subject, preview, html, text, category };
}

/** Render a code-defined email (html + plain text) on the shared layout. */
export async function renderEmail<K extends EmailId>(id: K, props: EmailProps<K>, opts: RenderOptions = {}): Promise<RenderedEmail> {
  const def = EMAILS[id] as unknown as EmailDef<EmailProps<K>>;
  if (!def) throw new Error(`Unknown email: ${String(id)}`);
  const ctx = ctxFor(def.category, opts, def.reason);
  if (ctx.category === 'marketing' && !ctx.unsubscribeUrl) throw new Error(`Marketing email "${String(id)}" needs an unsubscribe link (CASL).`);
  const preview = def.preview(props);
  const el = <Layout ctx={ctx} preview={preview}>{def.body(props)}</Layout>;
  return finish(el, def.subject(props), preview, def.category);
}

/** Render an admin-written block template (always marketing) on the shared layout. */
export async function renderBlocks(input: { subject: string; preview?: string; blocks: Block[]; vars: Vars }, opts: RenderOptions & { category?: EmailCategory } = {}): Promise<RenderedEmail> {
  const category = opts.category ?? 'marketing';
  const ctx = ctxFor(category, opts);
  if (category === 'marketing' && !ctx.unsubscribeUrl) throw new Error('Marketing email needs an unsubscribe link (CASL).');
  const preview = fillVars(input.preview ?? '', input.vars);
  const el = <Layout ctx={ctx} preview={preview || undefined}><Blocks blocks={input.blocks} vars={input.vars} /></Layout>;
  return finish(el, fillVars(input.subject, input.vars), preview, category);
}

/** Gallery listing: every email with its sample data. */
export function listEmails() {
  return (Object.keys(EMAILS) as EmailId[]).map((id) => {
    const d = EMAILS[id] as EmailDef;
    return { id, name: d.name, description: d.description, category: d.category, audience: d.audience, trigger: d.trigger, sampleSubject: d.subject(d.sample) };
  });
}

export function sampleProps<K extends EmailId>(id: K): EmailProps<K> {
  return (EMAILS[id] as unknown as EmailDef<EmailProps<K>>).sample;
}
