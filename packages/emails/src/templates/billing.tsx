import * as React from 'react';
import { A, Button, Callout, Details, H1, P, Signoff } from '../layout';
import { defineEmail } from '../types';

export interface ReceiptProps { firstName: string; amount: string; planName: string; periodLabel: string; paidOn: string; invoiceUrl?: string; billingUrl: string }
export const paymentReceipt = defineEmail<ReceiptProps>({
  id: 'payment_receipt',
  name: 'Payment receipt',
  description: 'Confirms a subscription payment went through.',
  category: 'transactional',
  audience: 'Paying customers',
  trigger: 'Stripe invoice paid',
  subject: (p) => `Receipt: ${p.amount} for Tempo Books ${p.planName}`,
  preview: (p) => `Paid ${p.paidOn}. Thanks for being a customer.`,
  body: (p) => (
    <>
      <H1>Thanks for your payment</H1>
      <P>Hi {p.firstName}, we received your payment for Tempo Books.</P>
      <Details rows={[['Amount', p.amount], ['Plan', p.planName], ['Period', p.periodLabel], ['Paid on', p.paidOn]]} />
      {p.invoiceUrl ? <Button href={p.invoiceUrl}>View invoice</Button> : null}
      <P muted small>Manage your plan and payment method in <A href={p.billingUrl}>Settings, Billing</A>.</P>
    </>
  ),
  sample: { firstName: 'Amara', amount: '$29.00 CAD', planName: 'Pro', periodLabel: 'Dec 5, 2026 to Jan 5, 2027', paidOn: 'Dec 5, 2026', invoiceUrl: 'https://invoice.stripe.com/i/sample', billingUrl: 'https://gettempo.ca/settings' },
});

export interface PaymentFailedProps { firstName: string; amount: string; planName: string; nextRetryDate?: string; portalUrl: string; graceDays?: number }
export const paymentFailed = defineEmail<PaymentFailedProps>({
  id: 'payment_failed',
  name: 'Payment failed',
  description: 'A subscription payment was declined. First step of the dunning journey.',
  category: 'transactional',
  audience: 'Customers whose card was declined',
  trigger: 'Stripe invoice payment failed',
  subject: () => 'Action needed: your Tempo Books payment did not go through',
  preview: (p) => `Update your card to keep full access to ${p.planName}.`,
  body: (p) => (
    <>
      <H1>Your payment didn't go through</H1>
      <P>Hi {p.firstName}, we couldn't charge <strong>{p.amount}</strong> for your Tempo Books {p.planName} plan. This usually means the card expired or the bank declined it.</P>
      <Callout tone="warning">
        {p.nextRetryDate ? `We'll try again on ${p.nextRetryDate}. ` : ''}
        If it isn't fixed within {p.graceDays ?? 7} days, your account becomes read only. Your data is always safe and exportable.
      </Callout>
      <Button href={p.portalUrl}>Update payment method</Button>
      <P muted small>Already fixed it? You can ignore this email.</P>
    </>
  ),
  sample: { firstName: 'Amara', amount: '$29.00 CAD', planName: 'Pro', nextRetryDate: 'Dec 8, 2026', portalUrl: 'https://gettempo.ca/settings', graceDays: 7 },
});

export interface ReadOnlyProps { firstName: string; planName: string; portalUrl: string; exportUrl: string }
export const accountReadOnly = defineEmail<ReadOnlyProps>({
  id: 'account_read_only',
  name: 'Account is read only',
  description: 'The account moved to read only after the past-due grace period.',
  category: 'transactional',
  audience: 'Customers past due for more than the grace period',
  trigger: 'Daily billing check moves a business to read only',
  subject: () => 'Your Tempo Books account is now read only',
  preview: () => 'You can still view and export everything. Pay to unlock editing.',
  body: (p) => (
    <>
      <H1>Your account is read only</H1>
      <P>Hi {p.firstName}, we still haven't been able to collect payment for your {p.planName} plan, so your account is now read only.</P>
      <Callout tone="danger">You can view and export all your records, but you can't add or change anything until the payment goes through.</Callout>
      <Button href={p.portalUrl}>Pay now and unlock</Button>
      <P muted small>Need your records for your accountant? <A href={p.exportUrl}>Export them any time</A>. Nothing is ever deleted.</P>
    </>
  ),
  sample: { firstName: 'Amara', planName: 'Pro', portalUrl: 'https://gettempo.ca/settings', exportUrl: 'https://gettempo.ca/reports' },
});

export interface CancelledProps { firstName: string; planName: string; accessEndDate: string; resubscribeUrl: string }
export const subscriptionCancelled = defineEmail<CancelledProps>({
  id: 'subscription_cancelled',
  name: 'Subscription cancelled',
  description: 'Confirms a cancellation and what happens to the data.',
  category: 'transactional',
  audience: 'Customers who cancel',
  trigger: 'Stripe subscription deleted',
  subject: () => 'Your Tempo Books subscription is cancelled',
  preview: (p) => `Your records stay available to view and export after ${p.accessEndDate}.`,
  body: (p) => (
    <>
      <H1>Your subscription is cancelled</H1>
      <P>Hi {p.firstName}, your Tempo Books {p.planName} subscription has been cancelled. You won't be charged again.</P>
      <Details rows={[['Plan', p.planName], ['Full access until', p.accessEndDate], ['After that', 'Read only, export any time']]} />
      <P>Changed your mind? You can pick up exactly where you left off.</P>
      <Button href={p.resubscribeUrl}>Resubscribe</Button>
      <P muted small>We'd love to know what we could do better. Just reply to this email.</P>
    </>
  ),
  sample: { firstName: 'Amara', planName: 'Pro', accessEndDate: 'Jan 5, 2027', resubscribeUrl: 'https://gettempo.ca/settings' },
});

export interface UpcomingProps { firstName: string; amount: string; renewalDate: string; planName: string; portalUrl: string }
export const upcomingPayment = defineEmail<UpcomingProps>({
  id: 'upcoming_payment',
  name: 'Upcoming payment',
  description: 'Heads-up a few days before a subscription renews.',
  category: 'transactional',
  audience: 'Paying customers',
  trigger: 'Stripe upcoming invoice',
  subject: (p) => `Your Tempo Books plan renews on ${p.renewalDate}`,
  preview: (p) => `${p.amount} for ${p.planName}. No action needed.`,
  body: (p) => (
    <>
      <H1>Your plan renews soon</H1>
      <P>Hi {p.firstName}, just a heads-up: your Tempo Books plan renews automatically. No action needed.</P>
      <Details rows={[['Plan', p.planName], ['Renews on', p.renewalDate], ['Amount', p.amount]]} />
      <Button href={p.portalUrl}>Manage subscription</Button>
    </>
  ),
  sample: { firstName: 'Amara', amount: '$290.00 CAD', renewalDate: 'Dec 12, 2026', planName: 'Pro (yearly)', portalUrl: 'https://gettempo.ca/settings' },
});

export interface AiCapProps { firstName: string; usageCount: number; cap: number; percentage: number; isAtCap: boolean; pricingUrl: string }
export const aiCapWarning = defineEmail<AiCapProps>({
  id: 'ai_cap_warning',
  name: 'AI limit warning',
  description: 'Sent at 80% and 100% of the monthly AI allowance.',
  category: 'transactional',
  audience: 'Customers near or at their AI limit',
  trigger: 'AI usage crosses 80% or 100%',
  subject: (p) => p.isAtCap ? 'You have reached this month’s AI limit' : `You've used ${p.percentage}% of this month's AI allowance`,
  preview: (p) => `${p.usageCount} of ${p.cap} AI credits used.`,
  body: (p) => (
    <>
      <H1>{p.isAtCap ? 'AI limit reached' : 'Heads-up on AI usage'}</H1>
      <P>Hi {p.firstName}, you've used <strong>{p.usageCount} of {p.cap}</strong> AI credits this month ({p.percentage}%).</P>
      <Callout tone={p.isAtCap ? 'danger' : 'warning'}>
        {p.isAtCap
          ? 'AI features are paused until your allowance resets next month. Everything else keeps working.'
          : 'When you reach the limit, AI features pause until next month. Everything else keeps working.'}
      </Callout>
      <Button href={p.pricingUrl}>See plans with more AI</Button>
    </>
  ),
  sample: { firstName: 'Amara', usageCount: 80, cap: 100, percentage: 80, isAtCap: false, pricingUrl: 'https://gettempo.ca/pricing' },
});

export interface RefundProps { firstName: string; refundAmount: string; originalChargeDate: string; reason?: string }
export const refundProcessed = defineEmail<RefundProps>({
  id: 'refund_processed',
  name: 'Refund processed',
  description: 'Confirms a refund an admin issued.',
  category: 'transactional',
  audience: 'Customers who were refunded',
  trigger: 'Admin issues a refund',
  subject: () => 'Your Tempo Books refund is on its way',
  preview: (p) => `${p.refundAmount} back to your card in 5 to 10 business days.`,
  body: (p) => (
    <>
      <H1>Your refund is on its way</H1>
      <P>Hi {p.firstName}, we've refunded <strong>{p.refundAmount}</strong> for the charge on {p.originalChargeDate}. It usually shows up on your statement in 5 to 10 business days, depending on your bank.</P>
      {p.reason ? <P>{p.reason}</P> : null}
      <P>Your records stay available so you can export them whenever you need.</P>
      <Signoff />
    </>
  ),
  sample: { firstName: 'Amara', refundAmount: '$29.00 CAD', originalChargeDate: 'Nov 5, 2026' },
});

export interface CheckoutReminderProps { firstName?: string; planName: string; checkoutUrl: string; step: 1 | 2 | 3 }
export const checkoutReminder = defineEmail<CheckoutReminderProps>({
  id: 'checkout_reminder',
  name: 'Checkout reminder',
  description: 'Checkout recovery journey: 1 hour, 1 day and 3 days after an unfinished checkout. Stops as soon as they pay.',
  category: 'marketing',
  audience: 'People who started but did not finish checkout',
  trigger: 'Checkout not finished (journey)',
  reason: 'you started signing up for Tempo Books',
  subject: (p) => p.step === 1 ? 'Your Tempo Books setup is almost done'
    : p.step === 2 ? 'Still thinking it over?'
    : 'Last reminder: finish setting up Tempo Books',
  preview: (p) => p.step === 3 ? 'We will stop reminding you after this one.' : `Pick up where you left off with ${p.planName}.`,
  body: (p) => (
    <>
      <H1>{p.step === 1 ? 'You were almost there' : p.step === 2 ? 'Still thinking it over?' : 'One last nudge'}</H1>
      <P>Hi {p.firstName || 'there'}, you started setting up Tempo Books {p.planName} but didn't finish checkout.</P>
      {p.step === 2 ? <P>Most owners connect their bank and see their first sorted transactions in under five minutes. If something got in the way, reply and tell us; a real person reads every reply.</P> : null}
      {p.step === 3 ? <P>This is our last reminder. Your spot is saved if you want it.</P> : null}
      <Button href={p.checkoutUrl}>Finish checkout</Button>
    </>
  ),
  sample: { firstName: 'Jordan', planName: 'Pro', checkoutUrl: 'https://gettempo.ca/pricing?plan=pro&cycle=monthly', step: 1 },
});
