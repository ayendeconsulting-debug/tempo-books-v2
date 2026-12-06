import type { Metadata } from 'next';
import Link from 'next/link';
import { Check, Minus } from 'lucide-react';
import { PlanCards } from '@/components/marketing/plan-cards';
import { ClosingCta, Container, PageIntro } from '@/components/marketing/sections';
import { FAQS, FaqList } from '../faq-accordion';

export const metadata: Metadata = {
  title: 'Pricing: Tempo Books',
  description: 'Basic $9, Pro $29 and Business $49 CAD a month. Pay yearly and get two months free.',
};

type Cell = boolean | string;

const COMPARISON: { group: string; rows: { label: string; basic: Cell; pro: Cell; business: Cell }[] }[] = [
  {
    group: 'Everyday money',
    rows: [
      { label: 'Bank sync through Plaid', basic: true, pro: true, business: true },
      { label: 'CSV and PDF statement import', basic: true, pro: true, business: true },
      { label: 'Automatic categories', basic: true, pro: true, business: true },
      { label: 'Budgets and savings goals', basic: true, pro: true, business: false },
      { label: 'Net worth and upcoming payments', basic: true, pro: true, business: false },
    ],
  },
  {
    group: 'Self-employed',
    rows: [
      { label: 'Personal and business split, business-use %', basic: false, pro: true, business: false },
      { label: 'Mileage, vehicles and T2125 estimate', basic: false, pro: true, business: false },
      { label: 'Invoices and receipts', basic: false, pro: true, business: true },
      { label: 'HST/GST and CCA schedule', basic: false, pro: true, business: true },
    ],
  },
  {
    group: 'Books and reports',
    rows: [
      { label: 'Double-entry ledger and journal entries', basic: false, pro: true, business: true },
      { label: 'Income statement, balance sheet, trial balance, general ledger', basic: false, pro: true, business: true },
      { label: 'Year-end package', basic: false, pro: true, business: true },
      { label: 'Bills and payments, payroll', basic: false, pro: false, business: true },
      { label: 'Recurring entries', basic: false, pro: false, business: true },
      { label: 'Fiscal year lock and audit log', basic: false, pro: false, business: true },
    ],
  },
  {
    group: 'Team and AI',
    rows: [
      { label: 'Invite your accountant', basic: false, pro: '1 accountant', business: '1 accountant' },
      { label: 'View-only team members', basic: false, pro: false, business: '3 viewers' },
      { label: 'AI assistant', basic: '100 a month', pro: '1,000 a month', business: '3,000 a month' },
    ],
  },
];

function CellView({ value }: { value: Cell }) {
  if (value === true) return <><Check className="mx-auto h-5 w-5 text-primary" aria-hidden="true" /><span className="sr-only">Included</span></>;
  if (value === false) return <><Minus className="mx-auto h-4 w-4 text-muted-foreground" aria-hidden="true" /><span className="sr-only">Not included</span></>;
  return <span className="text-[13px] text-text-secondary">{value}</span>;
}

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  const { start } = await searchParams;
  return (
    <>
      {start === '1' && (
        <div role="status" className="border-b border-warning/20 bg-warning-light">
          <Container className="py-3 text-sm text-warning">
            Choose a plan to keep using Tempo. Your books and history are safe.
          </Container>
        </div>
      )}
      <PageIntro
        eyebrow="Prices in Canadian dollars"
        title="Simple pricing that grows with you."
        intro="Three plans, no hidden fees. Pay yearly and get two months free."
      />

      <section aria-label="Plans" className="bg-background">
        <Container className="pb-16 pt-10 sm:pb-20">
          <PlanCards toggle headingLevel="h2" />
        </Container>
      </section>

      <section aria-labelledby="compare-heading" className="bg-card">
        <Container className="py-16 sm:py-20">
          <h2 id="compare-heading" className="text-[28px] font-bold tracking-[-0.02em] text-foreground sm:text-[32px]">Compare plans</h2>
          <div className="relative mt-8 overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-background">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left font-semibold text-text-secondary">Feature</th>
                  {['Basic', 'Pro', 'Business'].map((p) => (
                    <th key={p} scope="col" className="w-[22%] px-4 py-3 text-center font-semibold text-foreground">{p}</th>
                  ))}
                </tr>
              </thead>
              {COMPARISON.map((g) => (
                <tbody key={g.group}>
                  <tr className="border-t border-border bg-primary-light/50">
                    <th scope="colgroup" colSpan={4} className="px-4 py-2.5 text-left text-[13px] font-semibold text-primary-hover">{g.group}</th>
                  </tr>
                  {g.rows.map((r) => (
                    <tr key={r.label} className="border-t border-border">
                      <th scope="row" className="px-4 py-3 text-left font-normal text-foreground">{r.label}</th>
                      <td className="px-4 py-3 text-center"><CellView value={r.basic} /></td>
                      <td className="px-4 py-3 text-center"><CellView value={r.pro} /></td>
                      <td className="px-4 py-3 text-center"><CellView value={r.business} /></td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </Container>
      </section>

      <section aria-labelledby="billing-faq" className="border-t border-border bg-background">
        <Container className="py-16 sm:py-20">
          <div className="max-w-3xl">
            <h2 id="billing-faq" className="mb-6 text-[28px] font-bold tracking-[-0.02em] text-foreground sm:text-[32px]">Billing questions</h2>
            <FaqList items={FAQS.filter((f) => f.topic === 'Billing')} />
            <Link href="/faq" className="mt-6 inline-flex min-h-11 items-center text-[15px] font-medium text-primary hover:underline underline-offset-4">
              See all questions
            </Link>
          </div>
        </Container>
      </section>

      <ClosingCta />
    </>
  );
}
