import * as React from 'react';
import { A, Button, Callout, DataTable, Details, H1, P, Signoff } from '../layout';
import { defineEmail } from '../types';

export interface PartnerLinkProps { name: string; dashboardUrl: string }
export const partnerDashboardLink = defineEmail<PartnerLinkProps>({
  id: 'partner_dashboard_link',
  name: 'Partner dashboard link',
  description: 'Sign-in link to the partner dashboard (valid 7 days).',
  category: 'transactional',
  audience: 'Referral partners',
  trigger: 'Partner or admin asks for a new link',
  subject: () => 'Your Tempo Books partner dashboard',
  preview: () => 'Your sign-in link is inside. It works for 7 days.',
  body: (p) => (
    <>
      <H1>Your partner dashboard</H1>
      <P>Hi {p.name}, use the button below to see your referrals, commissions and payouts.</P>
      <Button href={p.dashboardUrl}>Open dashboard</Button>
      <P muted small>This link works for 7 days. You can ask for a new one from the dashboard sign-in page at any time.</P>
    </>
  ),
  sample: { name: 'Kemi Adeyemi', dashboardUrl: 'https://gettempo.ca/partner-dashboard?token=sample' },
});

export interface PartnerWelcomeProps { name: string; referralUrl: string; code: string; commissionLabel: string; holdDays: number; dashboardUrl: string }
export const partnerWelcome = defineEmail<PartnerWelcomeProps>({
  id: 'partner_welcome',
  name: 'Partner welcome',
  description: 'Sent when a partner application is approved, with their link and how commission works.',
  category: 'transactional',
  audience: 'Newly approved partners',
  trigger: 'Partner application approved (by rule or by an admin)',
  subject: () => "You're a Tempo Books partner",
  preview: (p) => `Your link is ready. You earn ${p.commissionLabel}.`,
  body: (p) => (
    <>
      <H1>Welcome aboard, {p.name}</H1>
      <P>Your partner application is approved. Share your link with small business owners and you'll earn <strong>{p.commissionLabel}</strong> on every paying customer you refer.</P>
      <Details rows={[['Your link', <A key="l" href={p.referralUrl}>{p.referralUrl.replace(/^https?:\/\//, '')}</A>], ['Your code', p.code], ['Commission', p.commissionLabel], ['Paid out', `Monthly, after a ${p.holdDays}-day hold`]]} />
      <Button href={p.dashboardUrl}>Open your dashboard</Button>
      <P muted small>Commission is held {p.holdDays} days after each payment in case of refunds, then grouped into a monthly payout.</P>
      <Signoff />
    </>
  ),
  sample: { name: 'Kemi Adeyemi', referralUrl: 'https://gettempo.ca/?ref=kemi-adeyemi', code: 'KEMI-ADEYEMI', commissionLabel: '20% for 12 months', holdDays: 30, dashboardUrl: 'https://gettempo.ca/partner-dashboard' },
});

export interface PartnerReferralProps { name: string; referredLabel: string; planName?: string; dashboardUrl: string }
export const partnerReferralSignedUp = defineEmail<PartnerReferralProps>({
  id: 'partner_referral_signed_up',
  name: 'Partner: referral signed up',
  description: 'Tells a partner someone signed up with their link.',
  category: 'transactional',
  audience: 'Referral partners',
  trigger: 'A referred business signs up',
  subject: () => 'Someone signed up with your Tempo Books link',
  preview: (p) => `${p.referredLabel} just joined.`,
  body: (p) => (
    <>
      <H1>New referral</H1>
      <P>Good news, {p.name}: <strong>{p.referredLabel}</strong> signed up for Tempo Books with your link{p.planName ? ` on the ${p.planName} plan` : ''}.</P>
      <P>You'll earn commission once their first payment clears.</P>
      <Button href={p.dashboardUrl}>See your referrals</Button>
    </>
  ),
  sample: { name: 'Kemi Adeyemi', referredLabel: 'A design studio in Toronto', planName: 'Pro', dashboardUrl: 'https://gettempo.ca/partner-dashboard' },
});

export interface StatementRow { label: string; date: string; amount: string; status: string }
export interface PartnerStatementProps { name: string; monthLabel: string; earned: string; held: string; payable: string; rows: StatementRow[]; dashboardUrl: string }
export const partnerMonthlyStatement = defineEmail<PartnerStatementProps>({
  id: 'partner_monthly_statement',
  name: 'Partner monthly statement',
  description: 'Monthly summary of commission earned, held and payable.',
  category: 'transactional',
  audience: 'Referral partners with activity',
  trigger: 'First of each month',
  subject: (p) => `Your Tempo Books partner statement for ${p.monthLabel}`,
  preview: (p) => `${p.payable} ready to pay, ${p.held} on hold.`,
  body: (p) => (
    <>
      <H1>{p.monthLabel} statement</H1>
      <P>Hi {p.name}, here's your partner activity.</P>
      <Details rows={[['Earned this month', p.earned], ['On hold (30 days)', p.held], ['In this month’s payout', p.payable]]} />
      {p.rows.length ? <DataTable head={['Customer', 'Date', 'Commission', 'Status']} alignRight={[2]} rows={p.rows.map((r) => [r.label, r.date, r.amount, r.status])} /> : null}
      <Callout tone="info">Payouts are approved at the start of each month and sent by Stripe or Interac e-Transfer.</Callout>
      <Button href={p.dashboardUrl}>Open dashboard</Button>
    </>
  ),
  sample: {
    name: 'Kemi Adeyemi', monthLabel: 'November 2026', earned: '$34.80', held: '$17.40', payable: '$52.20',
    rows: [
      { label: 'Design studio, Toronto', date: 'Nov 3', amount: '$5.80', status: 'Payable' },
      { label: 'Bakery, Hamilton', date: 'Nov 18', amount: '$5.80', status: 'On hold' },
    ],
    dashboardUrl: 'https://gettempo.ca/partner-dashboard',
  },
});

export interface ReferralCreditProps { firstName: string; friendLabel: string; creditAmount: string; referralUrl: string }
export const referralCreditEarned = defineEmail<ReferralCreditProps>({
  id: 'referral_credit_earned',
  name: 'Referral credit earned',
  description: "Customer referral: the referrer's free month was added after their friend's first payment cleared the hold.",
  category: 'transactional',
  audience: 'Customers who referred a friend',
  trigger: "Friend's first payment clears the 30-day hold",
  subject: () => 'You earned a free month of Tempo Books',
  preview: (p) => `${p.creditAmount} credit added to your account.`,
  body: (p) => (
    <>
      <H1>Thanks for spreading the word</H1>
      <P>Hi {p.firstName}, {p.friendLabel} is now a paying Tempo Books customer, so we've added <strong>{p.creditAmount}</strong> (one month) to your account. It comes off your next bill automatically.</P>
      <P>Know someone else who'd like calmer books? Your link keeps working.</P>
      <Button href={p.referralUrl}>Share your link</Button>
    </>
  ),
  sample: { firstName: 'Amara', friendLabel: 'Your friend', creditAmount: '$29.00 CAD', referralUrl: 'https://gettempo.ca/settings/referrals' },
});
