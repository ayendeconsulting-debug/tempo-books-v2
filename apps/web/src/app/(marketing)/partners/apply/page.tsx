import type { Metadata } from 'next';
import { BadgeDollarSign, CalendarClock, Link2 } from 'lucide-react';
import { Container, PageIntro } from '@/components/marketing/sections';
import { ApplyForm } from './apply-form';

export const metadata: Metadata = {
  title: 'Become a partner: Tempo Books',
  description: 'Bookkeepers, accountants and communities: refer small businesses to Tempo Books and earn commission on every payment.',
};

const POINTS = [
  { icon: Link2, title: 'Your own link', body: 'Share it with clients and your community. Sign-ups and payments are tracked for you.' },
  { icon: BadgeDollarSign, title: 'Commission on every payment', body: 'You earn a share of each payment your referrals make while you stay a partner.' },
  { icon: CalendarClock, title: 'Paid monthly', body: 'Each payment is held 30 days in case of refunds, then paid out monthly by Stripe or Interac e-Transfer.' },
];

/** Phase 40.9 D — public apply-to-partner page. */
export default function PartnerApplyPage() {
  return (
    <>
      <PageIntro
        eyebrow="Partners"
        title="Refer small businesses. Earn every month."
        intro="For bookkeepers, accountants, and anyone whose community runs a small business in Canada. Most applications are approved right away."
      />
      <section className="bg-card">
        <Container className="grid grid-cols-1 gap-10 py-14 sm:py-20 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
          <ul className="flex flex-col gap-6">
            {POINTS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-foreground">{title}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-text-secondary">{body}</p>
                </div>
              </li>
            ))}
          </ul>
          <ApplyForm />
        </Container>
      </section>
    </>
  );
}
