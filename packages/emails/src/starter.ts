import type { Block } from './blocks';

/**
 * Phase 40.9 — the small, clean starter set of marketing templates. These
 * replace the old 1,300-line HTML seed. The API seeds them once (by key);
 * after that, admins edit them freely in Growth, Email templates.
 * Journeys (40.9 B) refer to them by key.
 */
export interface StarterTemplate {
  key: string;
  name: string;
  description: string;
  subject: string;
  preview: string;
  /** CASL unsubscribe category. */
  category: 'tips' | 'broadcasts' | 'partnership' | 'cold';
  blocks: Block[];
}

const sign = 'The Tempo Books team';

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    key: 'onboarding_connect_bank',
    name: 'Onboarding: connect your bank',
    description: 'Onboarding journey, day 2, only if no bank is connected yet.',
    subject: '{{first_name}}, one step left to put your books on autopilot',
    preview: 'Connect your bank and Autopilot starts sorting right away.',
    category: 'tips',
    blocks: [
      { type: 'heading', text: 'Let Autopilot do the sorting' },
      { type: 'text', text: 'Hi {{first_name}},\n\nYour Tempo Books account is set up, but no bank is connected yet. Once it is, Autopilot sorts your transactions into the right categories as they arrive, so you only look at the few it is unsure about.' },
      { type: 'button', label: 'Connect your bank', url: '{{app_url}}/settings/banks' },
      { type: 'text', text: 'It takes about two minutes and uses read-only, bank-level security. We never move money.\n\n' + sign },
    ],
  },
  {
    key: 'onboarding_first_win',
    name: 'Onboarding: first Autopilot win',
    description: 'Onboarding journey, after the first transactions are sorted.',
    subject: 'Autopilot just sorted your first transactions',
    preview: 'Here is how to teach it your preferences in one click.',
    category: 'tips',
    blocks: [
      { type: 'heading', text: 'Your first Autopilot win' },
      { type: 'text', text: 'Hi {{first_name}},\n\nAutopilot has started sorting your transactions. Each time you confirm or correct one, it learns, so next month needs even less of your time.' },
      { type: 'button', label: 'See what it did', url: '{{app_url}}/autopilot' },
      { type: 'text', text: '**Tip:** turn a correction into a rule with one click, and every future match is filed for you.' },
    ],
  },
  {
    key: 'upgrade_nudge',
    name: 'Upgrade nudge (Basic at a limit)',
    description: 'Sent when a Basic customer hits a plan limit.',
    subject: 'You have outgrown Basic, {{first_name}}',
    preview: 'Pro removes the limit you just hit.',
    category: 'tips',
    blocks: [
      { type: 'heading', text: 'You hit a Basic plan limit' },
      { type: 'text', text: 'Hi {{first_name}},\n\nYou reached the {{limit_name}} limit on Basic. Pro lifts it, adds Autopilot rules and lets you invite your accountant.' },
      { type: 'button', label: 'Compare plans', url: '{{app_url}}/pricing' },
      { type: 'text', text: 'Not ready? Everything you already have keeps working.' },
    ],
  },
  {
    key: 'win_back',
    name: 'Win-back (30 days after cancelling)',
    description: 'One email 30 days after a cancellation.',
    subject: 'Your books miss you, {{first_name}}',
    preview: 'Your records are still here. Pick up where you left off.',
    category: 'tips',
    blocks: [
      { type: 'heading', text: 'Your records are right where you left them' },
      { type: 'text', text: 'Hi {{first_name}},\n\nIt has been a month since you cancelled. Your data is safe, and if you come back everything is exactly as you left it, including your Autopilot rules.' },
      { type: 'button', label: 'Come back to Tempo', url: '{{app_url}}/settings' },
      { type: 'text', text: 'If something didn’t work for you, reply and tell us. We read every reply.\n\n' + sign },
    ],
  },
  {
    key: 'lead_nurture_1',
    name: 'Lead nurture 1: how Tempo works',
    description: 'Inbound lead nurture, day 2.',
    subject: 'How Tempo keeps your books tax-ready',
    preview: 'Three minutes a week instead of a weekend in April.',
    category: 'tips',
    blocks: [
      { type: 'heading', text: 'Tax-ready books in a few minutes a week' },
      { type: 'text', text: 'Hi {{first_name}},\n\nThanks again for your interest in Tempo Books. Here is how it works:\n\n**1. Connect your bank.** Transactions come in automatically.\n**2. Autopilot sorts them.** You confirm the few it is unsure about.\n**3. Reports are always ready.** Income statement, balance sheet and HST, any time.' },
      { type: 'button', label: 'Start free', url: '{{app_url}}/pricing' },
    ],
  },
  {
    key: 'lead_nurture_2',
    name: 'Lead nurture 2: questions?',
    description: 'Inbound lead nurture, day 6.',
    subject: 'Any questions about Tempo Books?',
    preview: 'Happy to help you decide.',
    category: 'tips',
    blocks: [
      { type: 'text', text: 'Hi {{first_name}},\n\nI wanted to check whether you had any questions about Tempo Books. Most owners ask about switching from spreadsheets, working with their accountant, and HST. We handle all three.\n\nJust reply to this email and a real person will answer.' },
      { type: 'button', label: 'See plans', url: '{{app_url}}/pricing' },
      { type: 'text', text: sign },
    ],
  },
  {
    key: 'partner_onboarding_tips',
    name: 'Partner onboarding tips',
    description: 'Partner onboarding journey, 3 days after approval.',
    subject: 'Three easy ways to share Tempo Books',
    preview: 'Where your link works best.',
    category: 'partnership',
    blocks: [
      { type: 'heading', text: 'Getting your first referral' },
      { type: 'text', text: 'Hi {{first_name}},\n\nPartners who get referrals fastest do one of these:\n\n**Add your link to your email signature.**\n**Mention Tempo when a client asks how to stay organised.**\n**Share it once in a newsletter or community group.**' },
      { type: 'button', label: 'Open your partner dashboard', url: '{{dashboard_url}}' },
    ],
  },
  {
    key: 'product_update',
    name: 'Product update',
    description: 'General broadcast template for news and feature updates.',
    subject: 'What’s new in Tempo Books',
    preview: 'A quick look at this month’s improvements.',
    category: 'broadcasts',
    blocks: [
      { type: 'heading', text: 'What’s new this month' },
      { type: 'text', text: 'Hi {{first_name}},\n\nHere is what we shipped:' },
      { type: 'divider' },
      { type: 'text', text: '**Feature name.** One or two sentences on what it does for you.' },
      { type: 'button', label: 'Try it now', url: '{{app_url}}' },
    ],
  },
  {
    key: 'cold_intro',
    name: 'Cold intro (CASL-limited)',
    description: 'For Apollo cold leads only: low volume, relevant role, never sent to consented-contact journeys.',
    subject: 'Bookkeeping for {{company}}',
    preview: 'A short note, one time.',
    category: 'cold',
    blocks: [
      { type: 'text', text: 'Hi {{first_name}},\n\nI run Tempo Books, a Canadian bookkeeping app for small businesses. Given your role at {{company}}, I thought it might be relevant: it sorts your bank transactions automatically and keeps HST and year-end reports ready.\n\nIf it’s useful, the link below has the details. If not, no reply needed and we won’t email again unless you ask.' },
      { type: 'button', label: 'See how it works', url: '{{app_url}}' },
      { type: 'text', text: 'Adesanya Ehinmidu\nFounder, Tempo Books' },
    ],
  },
];
