import type { Metadata } from 'next';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { FAQS, FAQ_TOPICS, FaqList, getTopicCounts, type FaqTopic } from '../faq-accordion';
import { ClosingCta, Container, PageIntro } from '@/components/marketing/sections';

export const metadata: Metadata = {
  title: 'FAQ: Tempo Books',
  description: 'Answers about pricing, security, bank connections, HST/GST and reports in Tempo Books.',
};

export default async function FaqPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { topic } = await searchParams;
  const selected: FaqTopic | 'All' = FAQ_TOPICS.find((t) => t.toLowerCase() === topic?.toLowerCase()) ?? 'All';
  const counts = getTopicCounts();
  const chips: (FaqTopic | 'All')[] = ['All', ...FAQ_TOPICS];

  return (
    <>
      <PageIntro
        eyebrow="FAQ"
        title="Straight answers to common questions."
        intro="Can't find what you need? Email hello@gettempo.ca and a person will reply."
      />

      <Container className="py-12 sm:py-16">
        <nav aria-label="FAQ topics" className="-mx-4 mb-8 overflow-x-auto px-4 [scrollbar-width:none]">
          <ul className="flex w-max gap-2">
            {chips.map((c) => {
              const active = c === selected;
              const count = c === 'All' ? FAQS.length : counts[c] ?? 0;
              return (
                <li key={c}>
                  <Link
                    href={c === 'All' ? '/faq' : `/faq?topic=${c}`}
                    aria-current={active ? 'page' : undefined}
                    scroll={false}
                    className={cn(
                      'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:border-primary',
                    )}
                  >
                    {c}
                    <span className={active ? 'text-primary-foreground/80' : 'text-muted-foreground'}>{count}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="max-w-3xl">
          {selected === 'All' ? (
            <div className="flex flex-col gap-10">
              {FAQ_TOPICS.map((t) => (
                <section key={t} aria-labelledby={`faq-${t}`}>
                  <h2 id={`faq-${t}`} className="mb-2 text-sm font-semibold text-primary">{t}</h2>
                  <FaqList items={FAQS.filter((f) => f.topic === t)} />
                </section>
              ))}
            </div>
          ) : (
            <FaqList items={FAQS.filter((f) => f.topic === selected)} />
          )}
        </div>
      </Container>

      <ClosingCta title="Still deciding? Start with the plan that fits today." />
    </>
  );
}
