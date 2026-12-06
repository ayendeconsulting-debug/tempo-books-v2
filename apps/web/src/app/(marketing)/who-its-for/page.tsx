import type { Metadata } from 'next';
import Link from 'next/link';
import { Check, PiggyBank, Briefcase, Building2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ClosingCta, Container, PageIntro } from '@/components/marketing/sections';
import { PLANS, formatCad, signUpHref, type PlanKey } from '@/components/marketing/content';

export const metadata: Metadata = {
  title: "Who it's for: Tempo Books",
  description: 'Tempo Books for personal money, the self-employed and incorporated small businesses in Canada.',
};

const PERSONAS: { plan: PlanKey; icon: typeof PiggyBank; title: string; body: string; points: string[] }[] = [
  {
    plan: 'basic',
    icon: PiggyBank,
    title: 'You want to know where your money goes',
    body: 'Students, savers and households who want their spending sorted and a clear view of what they own and owe.',
    points: ['Spending sorted into categories for you', 'Budgets and savings goals that track themselves', 'Net worth across all your accounts'],
  },
  {
    plan: 'pro',
    icon: Briefcase,
    title: 'You are self-employed and use one account for everything',
    body: 'Freelancers, contractors, drivers and consultants who pay business costs from a personal account and need clean numbers at tax time.',
    points: ['Each transaction tagged personal or business', 'Business costs paid personally tracked as owner contributions', 'HST/GST and invoices in the same place'],
  },
  {
    plan: 'business',
    icon: Building2,
    title: 'You run an incorporated business',
    body: 'Small companies with their own business bank accounts that want proper books without hiring a bookkeeper for the day to day.',
    points: ['Full double-entry ledger with chart of accounts', 'Invoices, bills and payroll', 'Year-end lock and ledger-based reports'],
  },
];

export default function WhoItsForPage() {
  return (
    <>
      <PageIntro
        eyebrow="Who it's for"
        title="Stay in control of your money. Stop the slow leaks."
        intro="Household, freelance or company: Tempo shows where every dollar goes, so nothing quietly bleeds away. Pick the description that sounds like you. Each one maps to a plan, and you can move up whenever your situation changes."
      />

      <section aria-label="Plans by situation" className="bg-card">
        <Container className="flex flex-col gap-6 py-16 sm:py-20">
          {PERSONAS.map(({ plan, icon: Icon, title, body, points }) => {
            const p = PLANS.find((x) => x.key === plan)!;
            return (
              <article
                key={plan}
                id={plan}
                className={cn(
                  'grid grid-cols-1 gap-6 rounded-2xl border p-6 sm:p-8 lg:grid-cols-[1.4fr_1fr] lg:gap-10',
                  p.featured ? 'border-primary' : 'border-border',
                )}
              >
                <div>
                  <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-primary-light text-primary">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h2 className="text-[24px] font-bold leading-tight tracking-[-0.02em] text-foreground sm:text-[28px]">{title}</h2>
                  <p className="mt-3 text-[17px] leading-relaxed text-text-secondary">{body}</p>
                  <ul className="mt-5 flex flex-col gap-2.5 text-[15px] text-foreground">
                    {points.map((pt) => (
                      <li key={pt} className="flex gap-2.5">
                        <Check className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden="true" />
                        {pt}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-col justify-between gap-5 rounded-xl bg-background p-6">
                  <div>
                    <p className="text-sm text-muted-foreground">Recommended plan</p>
                    <p className="mt-1 text-xl font-semibold text-foreground">{p.name}</p>
                    <p className="mt-2">
                      <span className="text-[32px] font-bold tracking-[-0.02em] tabular-nums text-foreground">{formatCad(p.monthly)}</span>
                      <span className="text-sm text-muted-foreground"> CAD a month</span>
                    </p>
                    <p className="text-[13px] text-muted-foreground">or {formatCad(p.annual)} a year</p>
                  </div>
                  <Link
                    href={signUpHref(plan)}
                    prefetch={false}
                    className={cn(
                      'inline-flex min-h-12 items-center justify-center rounded-md border text-[15px] font-medium transition-colors',
                      p.featured
                        ? 'border-primary bg-primary text-primary-foreground hover:bg-primary-hover'
                        : 'border-control-border bg-card text-foreground hover:bg-accent',
                    )}
                  >
                    Choose {p.name}
                  </Link>
                </div>
              </article>
            );
          })}
        </Container>
      </section>

      <ClosingCta />
    </>
  );
}
