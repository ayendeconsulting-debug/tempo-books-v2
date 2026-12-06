import * as React from 'react';
import { Button, Callout, Code, Details, H1, P, Signoff, A } from '../layout';
import { defineEmail } from '../types';

export interface WelcomeProps { firstName: string; planName: string; dashboardUrl: string; connectBankUrl: string }
export const welcome = defineEmail<WelcomeProps>({
  id: 'welcome',
  name: 'Welcome',
  description: 'Sent once when a new customer finishes onboarding.',
  category: 'transactional',
  audience: 'New customers',
  trigger: 'Onboarding finished',
  subject: () => 'Welcome to Tempo Books',
  preview: () => 'Your books are set up. Here is the one thing to do next.',
  body: (p) => (
    <>
      <H1>Welcome to Tempo Books, {p.firstName}</H1>
      <P>Your {p.planName} account is ready. Tempo keeps your books in order in the background, so tax time is calm instead of a scramble.</P>
      <P><strong>The one thing to do next:</strong> connect your business bank account. Autopilot starts sorting your transactions as soon as they arrive.</P>
      <Button href={p.connectBankUrl}>Connect your bank</Button>
      <P muted small>Prefer to look around first? <A href={p.dashboardUrl}>Open your dashboard</A>. Questions? Just reply to this email.</P>
      <Signoff />
    </>
  ),
  sample: { firstName: 'Amara', planName: 'Pro', dashboardUrl: 'https://gettempo.ca/dashboard', connectBankUrl: 'https://gettempo.ca/settings/banks' },
});

export interface AccountantInviteProps { inviterName: string; businessName: string; roleLabel: string; acceptUrl: string; expiresInDays?: number }
export const accountantInvite = defineEmail<AccountantInviteProps>({
  id: 'accountant_invite',
  name: 'Accountant invite',
  description: 'Invitation to join a business as its accountant or a viewer. Sent through Clerk (email.created webhook) when Clerk delivery is turned off for "Organization invitation".',
  category: 'transactional',
  audience: 'Accountants and viewers invited by an owner',
  trigger: 'Owner invites someone from Settings, Team',
  subject: (p) => `${p.inviterName} invited you to ${p.businessName} on Tempo Books`,
  preview: (p) => `Accept to see the books for ${p.businessName}.`,
  body: (p) => (
    <>
      <H1>You're invited to {p.businessName}</H1>
      <P>{p.inviterName} invited you to join <strong>{p.businessName}</strong> on Tempo Books as <strong>{p.roleLabel}</strong>.</P>
      <Button href={p.acceptUrl}>Accept invitation</Button>
      <P muted small>This invitation expires in {p.expiresInDays ?? 30} days. If you weren't expecting it, you can ignore this email.</P>
    </>
  ),
  sample: { inviterName: 'Amara Okafor', businessName: 'Okafor Design Studio', roleLabel: 'accountant', acceptUrl: 'https://gettempo.ca/sign-up?__clerk_ticket=sample', expiresInDays: 30 },
});

export interface VerificationCodeProps { code: string; purpose: string; expiresInMinutes?: number }
export const verificationCode = defineEmail<VerificationCodeProps>({
  id: 'verification_code',
  name: 'Sign-in code',
  description: 'One-time code for sign-in, sign-up or email verification. Sent through Clerk (email.created webhook) when Clerk delivery is turned off for "Verification code".',
  category: 'transactional',
  audience: 'Anyone signing in or signing up',
  trigger: 'Clerk sign-in, sign-up or email check',
  subject: (p) => `${p.code} is your Tempo Books code`,
  preview: (p) => `Use this code to ${p.purpose}.`,
  body: (p) => (
    <>
      <H1>Your code</H1>
      <P>Use this code to {p.purpose}.</P>
      <Code>{p.code}</Code>
      <P muted small>It expires in {p.expiresInMinutes ?? 10} minutes. If you didn't ask for it, you can ignore this email. Someone may have typed your address by mistake.</P>
    </>
  ),
  sample: { code: '482913', purpose: 'sign in to Tempo Books', expiresInMinutes: 10 },
});

export interface AutopilotWeeklyProps {
  firstName: string; businessName: string; weekLabel: string;
  handled: number; needsReview: number; minutesSaved: number;
  highlights: string[]; reviewUrl: string;
}
export const autopilotWeekly = defineEmail<AutopilotWeeklyProps>({
  id: 'autopilot_weekly',
  name: 'Weekly Autopilot summary',
  description: 'What Autopilot did in the last 7 days and what still needs a look.',
  category: 'transactional',
  audience: 'Owners with Autopilot on',
  trigger: 'Every Monday morning (Toronto time)',
  subject: (p) => p.needsReview
    ? `Autopilot sorted ${p.handled} transactions; ${p.needsReview} need you`
    : `Autopilot sorted ${p.handled} transactions this week`,
  preview: (p) => `${p.businessName}, week of ${p.weekLabel}.`,
  body: (p) => (
    <>
      <H1>Your week with Autopilot</H1>
      <P>Here's what happened in <strong>{p.businessName}</strong> for the week of {p.weekLabel}.</P>
      <Details rows={[
        ['Transactions sorted for you', String(p.handled)],
        ['Waiting for your review', String(p.needsReview)],
        ['Time saved (estimate)', `${Math.max(1, Math.round(p.minutesSaved))} min`],
      ]} />
      {p.highlights.length ? (
        <>
          <P><strong>Highlights</strong></P>
          {p.highlights.slice(0, 5).map((h, i) => <P key={i} style={{ margin: '0 0 8px' }}>• {h}</P>)}
        </>
      ) : null}
      {p.needsReview ? <Callout tone="warning">{p.needsReview} transaction{p.needsReview === 1 ? '' : 's'} need a quick decision before Autopilot can file them.</Callout> : null}
      <Button href={p.reviewUrl}>{p.needsReview ? 'Review now' : 'Open Autopilot'}</Button>
    </>
  ),
  sample: {
    firstName: 'Amara', businessName: 'Okafor Design Studio', weekLabel: 'Nov 30, 2026',
    handled: 47, needsReview: 3, minutesSaved: 38,
    highlights: ['Filed 12 Adobe and Figma charges under Software', 'Matched 4 client payments to open invoices', 'Spotted a duplicate Bell charge'],
    reviewUrl: 'https://gettempo.ca/autopilot',
  },
});

export interface LeadAckProps { firstName: string; bookUrl?: string }
export const leadAcknowledgement = defineEmail<LeadAckProps>({
  id: 'lead_acknowledgement',
  name: 'Lead acknowledgement',
  description: 'Thanks someone who filled in a contact or demo form.',
  category: 'transactional',
  audience: 'People who contact us',
  trigger: 'New lead from a form or webhook',
  subject: () => 'Thanks for reaching out to Tempo Books',
  preview: () => 'We got your message and will reply within one business day.',
  body: (p) => (
    <>
      <H1>Thanks, {p.firstName}</H1>
      <P>We got your message. Someone from Tempo Books will get back to you within one business day.</P>
      <P>In the meantime, you can start a free account and see your own numbers in about five minutes.</P>
      <Button href={p.bookUrl ?? 'https://gettempo.ca/pricing'}>See plans</Button>
      <Signoff />
    </>
  ),
  sample: { firstName: 'Jordan' },
});

export interface SetupNudgeProps {
  firstName: string;
  stepTitle: string;
  stepWhy: string;
  ctaLabel: string;
  ctaUrl: string;
  homeUrl: string;
  done: number;
  total: number;
  day: 1 | 3;
}
/** Phase 40.10 — the onboarding journey names the next open getting started step. */
export const setupNudge = defineEmail<SetupNudgeProps>({
  id: 'setup_nudge',
  name: 'Getting started nudge',
  description: 'Onboarding journey, day 1 and day 3: one email about the next open step on the getting started checklist. Never sent once setup is complete.',
  category: 'marketing',
  audience: 'New customers who have not finished getting started',
  trigger: 'Onboarding journey (1 and 3 days after onboarding)',
  reason: 'you recently started using Tempo Books',
  subject: (p) => p.day === 1 ? `Next up: ${p.stepTitle.toLowerCase()}` : `${p.done} of ${p.total} done. One more step?`,
  preview: (p) => p.stepWhy,
  body: (p) => (
    <>
      <H1>{p.day === 1 ? `Next up: ${p.stepTitle}` : `You're ${p.done} of ${p.total} steps in`}</H1>
      <P>Hi {p.firstName || 'there'}, {p.day === 1 ? 'nice start.' : 'you are close.'} The next step on your getting started list is <strong>{p.stepTitle.toLowerCase()}</strong>.</P>
      <P>{p.stepWhy}</P>
      <Button href={p.ctaUrl}>{p.ctaLabel}</Button>
      <P muted small>It takes a minute or two. You can see the whole list on your <A href={p.homeUrl}>Home page</A>. Questions? Just reply.</P>
      <Signoff />
    </>
  ),
  sample: {
    firstName: 'Amara', stepTitle: 'Send your first invoice', stepWhy: 'Invoices sent from Tempo match themselves to the payment when it lands.',
    ctaLabel: 'Create invoice', ctaUrl: 'https://gettempo.ca/invoices?setup=first_invoice', homeUrl: 'https://gettempo.ca/dashboard', done: 2, total: 6, day: 1,
  },
});
