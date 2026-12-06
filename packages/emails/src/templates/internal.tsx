import * as React from 'react';
import { Button, Callout, Details, H1, P } from '../layout';
import { defineEmail } from '../types';

export interface SignupAlertProps { name: string; email: string; signedUpAt: string; adminUrl: string }
export const adminSignupAlert = defineEmail<SignupAlertProps>({
  id: 'admin_signup_alert',
  name: 'Admin: new sign-up',
  description: 'Internal alert to the Tempo team for every new sign-up.',
  category: 'internal',
  audience: 'Tempo admins',
  trigger: 'Clerk user.created',
  subject: (p) => `New sign-up: ${p.name || p.email}`,
  preview: (p) => p.email,
  body: (p) => (
    <>
      <H1>New sign-up</H1>
      <Details rows={[['Name', p.name || '(not given)'], ['Email', p.email], ['Signed up', p.signedUpAt]]} />
      <Button href={p.adminUrl}>Open in admin</Button>
    </>
  ),
  sample: { name: 'Amara Okafor', email: 'amara@example.com', signedUpAt: 'Dec 5, 2026, 9:14 a.m. ET', adminUrl: 'https://admin.gettempo.ca/customers/users' },
});

export interface HotLeadProps {
  name: string; email: string; company?: string; title?: string; size?: string; location?: string; intent?: string;
  score: number; reason: string; action: string; draftedReply?: string; source: string; adminUrl: string;
}
export const adminHotLeadAlert = defineEmail<HotLeadProps>({
  id: 'admin_hot_lead_alert',
  name: 'Admin: lead scored',
  description: 'Internal alert with the AI score, reason and a drafted reply for each new inbound lead.',
  category: 'internal',
  audience: 'Tempo admins',
  trigger: 'Lead enriched and scored',
  subject: (p) => `[${p.score}/10] ${p.score >= 8 ? 'Hot' : p.score >= 5 ? 'Warm' : 'Cold'} lead: ${p.name}${p.company ? `, ${p.company}` : ''}`,
  preview: (p) => p.reason,
  body: (p) => (
    <>
      <Callout tone={p.score >= 8 ? 'danger' : p.score >= 5 ? 'warning' : 'neutral'}>
        Score {p.score}/10 ({p.score >= 8 ? 'hot' : p.score >= 5 ? 'warm' : 'cold'}). {p.reason}
      </Callout>
      <H1>{p.name}</H1>
      <Details rows={[
        ['Email', p.email], ['Company', p.company || '\u2014'], ['Title', p.title || '\u2014'], ['Size', p.size || '\u2014'],
        ['Location', p.location || '\u2014'], ['Intent', p.intent || '\u2014'], ['Source', p.source],
      ]} />
      <P><strong>Recommended action:</strong> {p.action}</P>
      {p.draftedReply ? <><P><strong>Drafted reply</strong></P><P muted>{p.draftedReply}</P></> : null}
      <Button href={p.adminUrl}>Open lead</Button>
    </>
  ),
  sample: {
    name: 'Jordan Lee', email: 'jordan@example.com', company: 'Lee Plumbing', title: 'Owner', size: '6 people', location: 'Mississauga, ON',
    intent: 'High / this month', score: 9, reason: 'Owner of a 6-person trades business, asked about HST filing.',
    action: 'Reply today and offer a 15-minute call.', draftedReply: 'Hi Jordan, thanks for reaching out about HST...', source: 'Website form',
    adminUrl: 'https://admin.gettempo.ca/growth/leads',
  },
});

export interface PartnerApplicationProps { name: string; email: string; company?: string; audience: string; decision: string; adminUrl: string }
export const adminPartnerApplication = defineEmail<PartnerApplicationProps>({
  id: 'admin_partner_application',
  name: 'Admin: partner application',
  description: 'Internal alert for a new partner application and what the auto-checks decided.',
  category: 'internal',
  audience: 'Tempo admins',
  trigger: 'Someone applies on the public partner page',
  subject: (p) => `Partner application: ${p.name} (${p.decision})`,
  preview: (p) => p.audience,
  body: (p) => (
    <>
      <H1>New partner application</H1>
      <Details rows={[['Name', p.name], ['Email', p.email], ['Company', p.company || '—'], ['Auto-check', p.decision]]} />
      <P>{p.audience}</P>
      <Button href={p.adminUrl}>Review in admin</Button>
    </>
  ),
  sample: { name: 'Kemi Adeyemi', email: 'kemi@example.com', company: 'Adeyemi CPA', audience: 'Bookkeeper with 40 small business clients in the GTA.', decision: 'Approved by rule', adminUrl: 'https://admin.gettempo.ca/growth/referrals' },
});
