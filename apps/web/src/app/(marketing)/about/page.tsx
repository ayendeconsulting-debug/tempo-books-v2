import type { Metadata } from 'next';
import { Scale, Leaf, MapPin, ShieldCheck } from 'lucide-react';
import { ClosingCta, Container, PageIntro } from '@/components/marketing/sections';

export const metadata: Metadata = {
  title: 'About: Tempo Books',
  description: 'Why we built Tempo Books: correct, calm bookkeeping for Canadians.',
};

const PRINCIPLES = [
  { icon: Scale, title: 'Correct first', body: 'Everything runs through a double-entry ledger. If the numbers do not balance, Tempo will not post them.' },
  { icon: Leaf, title: 'Calm by design', body: 'One clear action per screen and a few numbers that matter, so keeping up takes minutes, not evenings.' },
  { icon: MapPin, title: 'Made for Canada', body: 'HST/GST tracking, provincial tax rates and Canadian banks through Plaid are part of the core, not add-ons.' },
  { icon: ShieldCheck, title: 'Your data is yours', body: 'Read-only bank access, encrypted bank tokens, and we never sell your data.' },
];

export default function AboutPage() {
  return (
    <>
      <PageIntro
        eyebrow="About"
        title="Bookkeeping that keeps up, so you don't have to."
        intro="Most people only look at their books at tax time, and by then it is a scramble. Tempo keeps them clean every month: it sorts what comes in from your bank, you confirm it, and the ledger does the rest."
      />

      <section aria-labelledby="why-heading" className="bg-card">
        <Container className="grid grid-cols-1 gap-8 py-16 sm:py-20 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
          <h2 id="why-heading" className="text-[28px] font-bold leading-[1.12] tracking-[-0.02em] text-foreground sm:text-[36px]">
            Why we built Tempo
          </h2>
          <div className="flex flex-col gap-4 text-[17px] leading-relaxed text-text-secondary">
            <p>
              Spreadsheets break, and full accounting suites expect you to be an accountant. Freelancers and small
              businesses in Canada sit in between: they need numbers they can trust and file from, without learning
              debits and credits.
            </p>
            <p>
              Tempo keeps the accounting rigour under the hood and puts a simple review flow on top. You see a
              handful of figures that matter, a list of things to confirm, and reports that are ready when your
              accountant or the CRA asks for them.
            </p>
          </div>
        </Container>
      </section>

      <section aria-labelledby="principles-heading" className="border-t border-border bg-background">
        <Container className="py-16 sm:py-20">
          <h2 id="principles-heading" className="text-[28px] font-bold tracking-[-0.02em] text-foreground sm:text-[36px]">What we stand for</h2>
          <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PRINCIPLES.map(({ icon: Icon, title, body }) => (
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

      <ClosingCta />
    </>
  );
}
