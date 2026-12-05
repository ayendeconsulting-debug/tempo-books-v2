import type { Metadata } from 'next';
import {
  Landmark, Tags, Receipt, FileBarChart, FileText, Lock, Car, Scale,
} from 'lucide-react';
import { ClosingCta, Container, FeatureRows, HowItWorks, PageIntro, PrimaryLink, SecondaryLink } from '@/components/marketing/sections';
import { CTA_LABEL, signUpHref } from '@/components/marketing/content';

export const metadata: Metadata = {
  title: 'Features: Tempo Books',
  description: 'Bank sync, automatic sorting, personal and business split, HST/GST tracking, invoices and ledger-based reports.',
};

const CAPABILITIES = [
  { icon: Landmark, title: 'Bank sync and imports', body: 'Connect accounts through Plaid with read-only access, or upload CSV and PDF statements. Duplicates are skipped automatically.' },
  { icon: Tags, title: 'Automatic sorting', body: 'Tempo suggests a category for each transaction and learns from your rules. You confirm, change or split it.' },
  { icon: Scale, title: 'A real double-entry ledger', body: 'Every confirmed transaction becomes a balanced journal entry. Unbalanced entries are rejected, so totals always agree.' },
  { icon: Receipt, title: 'HST/GST tracking', body: 'Tax is separated on every sale and purchase and posted to your tax account, with a running balance for your next return.' },
  { icon: FileText, title: 'Invoices', body: 'Create invoices, record payments and see what you are owed, with every payment posted to the ledger.' },
  { icon: Car, title: 'Mileage and receipts', body: 'Log business trips and attach receipts to transactions, so the support for each expense is in one place.' },
  { icon: FileBarChart, title: 'Reports from the ledger', body: 'Income statement, balance sheet, trial balance and general ledger, filterable by date and exportable to PDF or CSV.' },
  { icon: Lock, title: 'Year-end lock and audit trail', body: 'Lock a finished fiscal year so it cannot change, and see who changed what with a full audit trail.' },
];

export default function FeaturesPage() {
  return (
    <>
      <PageIntro
        eyebrow="Features"
        title="Everything you need for clean books, nothing you don't."
        intro="Tempo does the sorting and the arithmetic. You confirm what it found and get reports you can file from."
      >
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <PrimaryLink href={signUpHref()}>{CTA_LABEL}</PrimaryLink>
          <SecondaryLink href="/pricing">See pricing</SecondaryLink>
        </div>
      </PageIntro>

      <FeatureRows />

      <section aria-labelledby="capabilities-heading" className="border-t border-border bg-background">
        <Container className="py-16 sm:py-[88px]">
          <h2 id="capabilities-heading" className="max-w-[640px] text-[28px] font-bold leading-[1.12] tracking-[-0.02em] text-foreground sm:text-[36px]">
            The details that keep your books right.
          </h2>
          <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-xl bg-card p-6 shadow-card">
                <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-primary-light text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="text-base font-semibold text-foreground">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-text-secondary">{body}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <HowItWorks />
      <ClosingCta />
    </>
  );
}
