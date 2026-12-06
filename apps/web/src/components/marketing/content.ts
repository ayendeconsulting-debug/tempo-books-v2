/**
 * Marketing copy and plan data, shared by the landing page and the
 * Pricing, Features and Who it's for pages.
 *
 * Only claims we can verify go here. Items still waiting on a decision
 * (SRD v40.5 open questions) are switched off below until confirmed:
 * "Canadian data residency" and the launch offer. There is no free trial.
 */

export type PlanKey = 'basic' | 'pro' | 'business';

export interface Plan {
  key: PlanKey;
  name: string;
  badge: string;
  who: string;
  monthly: number;
  /** Annual price is 10x monthly (two months free). */
  annual: number;
  featured?: boolean;
  items: string[];
}

export const PLANS: Plan[] = [
  {
    key: 'basic',
    name: 'Basic',
    badge: 'Personal',
    who: 'For students and savers keeping track of everyday money.',
    monthly: 9,
    annual: 90,
    items: [
      'Bank sync and automatic categories',
      'Budgets and savings goals',
      'Net worth tracking',
      'Monthly spending summary',
    ],
  },
  {
    key: 'pro',
    name: 'Pro',
    badge: 'Most popular',
    who: 'For freelancers and the self-employed who run business through a personal account.',
    monthly: 29,
    annual: 290,
    featured: true,
    items: [
      'Everything in Basic',
      'Split personal and business spending',
      'Invoices, mileage and receipts',
      'HST/GST, reports and a running tax estimate',
      'Invite your accountant',
    ],
  },
  {
    key: 'business',
    name: 'Business',
    badge: 'Business',
    who: 'For incorporated businesses with dedicated business accounts.',
    monthly: 49,
    annual: 490,
    items: [
      'Full double-entry ledger',
      'Invoices, bills and payroll',
      'HST/GST reports and year-end lock',
      'Your accountant plus 3 view-only people',
    ],
  },
];

export function signUpHref(plan?: PlanKey) {
  return plan ? `/sign-up?plan=${plan}` : '/sign-up';
}

/** Primary call to action. There is no free trial (Phase 40.3). */
export const CTA_LABEL = 'Get started';
export const CTA_NOTE = 'Cancel any time from Settings.';

export const TRUST_POINTS = [
  'Read-only bank access through Plaid',
  'Bank tokens encrypted with AES-256',
  'Every entry balanced in a double-entry ledger',
  'Your data is never sold',
];

export const STEPS = [
  {
    title: 'Connect your bank',
    body: 'Link your accounts in a few clicks, or upload a CSV or PDF statement. Transactions flow in on their own.',
    icon: 'bank',
  },
  {
    title: 'Confirm what Tempo sorted',
    body: 'Tempo suggests a category and whether it is personal or business. You confirm in one tap.',
    icon: 'check',
  },
  {
    title: 'Get tax-ready reports',
    body: 'Every entry is balanced in a real ledger, so your reports and HST figures are ready when you file.',
    icon: 'report',
  },
] as const;

export const FEATURE_ROWS = [
  {
    title: 'Personal and business, finally apart.',
    body: 'On Pro, every transaction from a mixed account is tagged personal or business. Business costs paid personally are tracked as owner contributions, so your books stay correct.',
    rows: [
      { k: 'Rogers Wireless, 60% business', v: '$57.00 business' },
      { k: 'Esso Toronto, vehicle', v: '$64.10 business' },
      { k: 'Loblaws', v: 'Personal' },
    ],
  },
  {
    title: 'HST/GST that adds itself up.',
    body: 'Tempo separates tax on every sale and purchase and keeps a running balance for your next return, with the due date in view.',
    rows: [
      { k: 'HST collected', v: '$1,094.60' },
      { k: 'Input tax credits', v: '−$378.95' },
      { k: 'Net owing, due Jan 31', v: '$715.65' },
    ],
  },
  {
    title: 'Reports your accountant can trust.',
    body: 'Income statement, balance sheet, trial balance and general ledger come straight from the ledger, filterable by date and exportable to PDF or CSV.',
    rows: [
      { k: 'Income statement', v: 'Net income $5,505' },
      { k: 'Balance sheet', v: 'Balanced' },
      { k: 'Trial balance', v: '$24,380 = $24,380' },
    ],
  },
];

export const formatCad = (n: number) => `$${n.toLocaleString('en-CA')}`;
