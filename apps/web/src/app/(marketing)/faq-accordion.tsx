import { ChevronDown } from 'lucide-react';

export type FaqTopic = 'Billing' | 'Security' | 'Banking' | 'Tax' | 'Reports' | 'Account';

export const FAQ_TOPICS: readonly FaqTopic[] = ['Billing', 'Security', 'Banking', 'Tax', 'Reports', 'Account'] as const;

export interface FaqEntry {
  q: string;
  a: string;
  topic: FaqTopic;
}

export const FAQS: FaqEntry[] = [
  {
    q: 'How much does Tempo cost?',
    a: 'Basic is $9, Pro is $29 and Business is $49 CAD a month. Pay yearly and you get two months free: $90, $290 or $490 a year.',
    topic: 'Billing',
  },
  {
    q: 'Is there a free trial?',
    a: 'No. You choose a plan when you sign up and pay through Stripe before you start. You can cancel any time from Settings.',
    topic: 'Billing',
  },
  {
    q: 'Can my accountant use my books?',
    a: 'Yes, on Pro and Business. Invite your accountant by email from Settings. Pro includes 1 accountant; Business includes 1 accountant and 3 view-only people.',
    topic: 'Billing',
  },
  {
    q: 'What payment methods do you accept?',
    a: 'All major credit and debit cards (Visa, Mastercard, American Express) through Stripe. Your card details are never stored on our servers.',
    topic: 'Billing',
  },
  {
    q: 'Can I switch plans?',
    a: 'Yes. Change plan from Settings at any time. Upgrades start straight away and you pay the difference. Downgrades start at your next billing date. Your data is always kept.',
    topic: 'Billing',
  },
  {
    q: 'Can I cancel at any time?',
    a: 'Yes. Cancel from Settings with no cancellation fee. You keep access until the end of the period you have paid for, then your books stay readable and exportable.',
    topic: 'Billing',
  },
  {
    q: 'Is my financial data secure?',
    a: 'Bank connections are read-only through Plaid, and the tokens that keep them connected are encrypted with AES-256. Each business has its own isolated set of books. We do not sell, trade or rent your personal or financial data.',
    topic: 'Security',
  },
  {
    q: 'How does bank connectivity work?',
    a: 'Tempo uses Plaid. You sign in to your bank in a Plaid-hosted window, and Tempo receives read-only access to your transactions. Tempo can never move money, and your bank login is never stored on our servers.',
    topic: 'Banking',
  },
  {
    q: 'Can I import my existing data?',
    a: 'Yes. Upload CSV or PDF bank statements and Tempo reads them, skips duplicates and suggests a category for each transaction, so you can bring in history from before you joined.',
    topic: 'Banking',
  },
  {
    q: 'Does Tempo handle HST and GST?',
    a: 'Yes. When a transaction has a tax code, Tempo splits the net amount and the tax into separate ledger lines and posts the tax to your HST/GST account, so the balance for your next return is always up to date.',
    topic: 'Tax',
  },
  {
    q: 'What reports does Tempo produce?',
    a: 'Income statement, balance sheet, trial balance and general ledger, all built from a double-entry ledger, filterable by date and exportable to PDF or CSV.',
    topic: 'Reports',
  },
  {
    q: 'Which plan is right for me?',
    a: 'Basic is for personal money: budgets, savings goals and net worth. Pro is for the self-employed who use one account for both personal and business spending. Business is for incorporated companies with their own business accounts.',
    topic: 'Account',
  },
  {
    q: 'Who is Tempo built for?',
    a: 'Tempo is built for people and small businesses in Canada, with HST/GST tracking and Canadian bank connections through Plaid.',
    topic: 'Account',
  },
];

export function getTopicCounts(): Record<FaqTopic, number> {
  return FAQS.reduce((acc, faq) => {
    acc[faq.topic] = (acc[faq.topic] ?? 0) + 1;
    return acc;
  }, {} as Record<FaqTopic, number>);
}

/** Accessible accordion built on <details>, so it works without JavaScript. */
export function FaqList({ items }: { items: FaqEntry[] }) {
  return (
    <div className="divide-y divide-border border-y border-border">
      {items.map((faq) => (
        <details key={faq.q} className="group">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left [&::-webkit-details-marker]:hidden">
            <span className="text-base font-medium text-foreground group-open:text-primary">{faq.q}</span>
            <ChevronDown
              className="h-5 w-5 flex-none text-muted-foreground transition-transform group-open:rotate-180 group-open:text-primary"
              aria-hidden="true"
            />
          </summary>
          <p className="pb-5 text-[15px] leading-relaxed text-text-secondary">{faq.a}</p>
        </details>
      ))}
    </div>
  );
}
