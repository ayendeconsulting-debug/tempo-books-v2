import Link from 'next/link';
import { Check, Landmark, FileText, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  CTA_LABEL, CTA_NOTE, FEATURE_ROWS, STEPS, TRUST_POINTS, signUpHref,
} from './content';

/* ── Layout helpers ─────────────────────────────────────────────────────── */

export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('mx-auto w-full max-w-[1200px] px-4 sm:px-6', className)}>{children}</div>;
}

export function SectionHeading({
  title, intro, className, as: Tag = 'h2',
}: { title: string; intro?: string; className?: string; as?: 'h1' | 'h2' }) {
  return (
    <div className={cn('max-w-[640px]', className)}>
      <Tag
        className={cn(
          'font-bold tracking-[-0.02em] text-foreground text-balance',
          Tag === 'h1' ? 'text-[34px] leading-[1.08] sm:text-[44px]' : 'text-[28px] leading-[1.12] sm:text-[36px]',
        )}
      >
        {title}
      </Tag>
      {intro ? <p className="mt-4 text-[17px] leading-relaxed text-text-secondary">{intro}</p> : null}
    </div>
  );
}

/** Intro band used at the top of inner marketing pages. */
export function PageIntro({ eyebrow, title, intro, children }: {
  eyebrow?: string; title: string; intro?: string; children?: React.ReactNode;
}) {
  return (
    <section className="border-b border-border bg-background">
      <Container className="py-14 sm:py-20">
        {eyebrow ? (
          <p className="mb-5 inline-block rounded-full bg-primary-light px-3 py-1.5 text-[13px] text-primary-hover">{eyebrow}</p>
        ) : null}
        <SectionHeading as="h1" title={title} intro={intro} />
        {children}
      </Container>
    </section>
  );
}

export function PrimaryLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex min-h-12 items-center justify-center rounded-md bg-primary px-[22px] text-base font-medium text-primary-foreground transition-colors hover:bg-primary-hover',
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function SecondaryLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex min-h-12 items-center justify-center rounded-md border border-control-border bg-card px-[22px] text-base font-medium text-foreground transition-colors hover:bg-accent',
        className,
      )}
    >
      {children}
    </Link>
  );
}

/* ── Security strip ─────────────────────────────────────────────────────── */

export function SecurityStrip() {
  return (
    <section aria-label="Security" className="border-b border-border bg-card">
      <Container>
        <ul className="grid grid-cols-1 gap-3 py-5 text-sm text-text-secondary sm:grid-cols-2 lg:flex lg:flex-wrap lg:justify-center lg:gap-x-8">
          {TRUST_POINTS.map((t) => (
            <li key={t} className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 flex-none text-primary" aria-hidden="true" />
              {t}
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

/* ── How it works ───────────────────────────────────────────────────────── */

const STEP_ICONS = { bank: Landmark, check: Check, report: FileText } as const;

export function HowItWorks({ title = 'Set up in one sitting. Ten minutes a week after that.' }: { title?: string }) {
  return (
    <section aria-labelledby="how-heading" className="bg-background">
      <Container className="py-16 sm:py-[88px]">
        <h2 id="how-heading" className="max-w-[640px] text-[28px] font-bold leading-[1.12] tracking-[-0.02em] text-foreground sm:text-[36px]">
          {title}
        </h2>
        <ol className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
          {STEPS.map((s, i) => {
            const Icon = STEP_ICONS[s.icon];
            return (
              <li key={s.title} className="rounded-xl bg-card p-6 shadow-card sm:p-7">
                <div className="mb-5 flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary-light text-primary">
                    <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
                  </span>
                  <span className="text-[13px] font-medium text-muted-foreground">Step {i + 1}</span>
                </div>
                <h3 className="text-title font-semibold text-foreground">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-text-secondary">{s.body}</p>
              </li>
            );
          })}
        </ol>
      </Container>
    </section>
  );
}

/* ── Feature rows ───────────────────────────────────────────────────────── */

export function FeatureRows({ rows = FEATURE_ROWS }: { rows?: typeof FEATURE_ROWS }) {
  return (
    <section aria-label="Features" className="bg-card">
      <Container className="flex flex-col gap-14 py-16 sm:gap-16 sm:py-[88px]">
        {rows.map((f, i) => (
          <div key={f.title} className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-12">
            <div className={cn(i % 2 === 1 && 'lg:order-2')}>
              <h2 className="text-[26px] font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-[30px]">{f.title}</h2>
              <p className="mt-3 text-[17px] leading-relaxed text-text-secondary">{f.body}</p>
            </div>
            <div className="flex flex-col gap-2.5 rounded-xl bg-background p-4 sm:p-6" aria-label="Example figures">
              {f.rows.map((r) => (
                <div key={r.k} className="flex items-center justify-between gap-3 rounded-lg bg-card px-4 py-3.5 text-sm shadow-card">
                  <span className="min-w-0 text-text-secondary">{r.k}</span>
                  <span className="whitespace-nowrap font-semibold tabular-nums text-foreground">{r.v}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </Container>
    </section>
  );
}

/* ── Closing call to action ─────────────────────────────────────────────── */

export function ClosingCta({
  title = 'Your books, ready before you need them.',
  note = CTA_NOTE,
}: { title?: string; note?: string }) {
  return (
    <section aria-label="Get started" className="bg-primary">
      <Container className="flex flex-col items-start gap-6 py-14 sm:py-[72px] md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <h2 className="text-[28px] font-bold leading-[1.1] tracking-[-0.02em] text-primary-foreground sm:text-[34px]">{title}</h2>
          <p className="mt-3 text-[17px] text-on-accent-muted">{note}</p>
        </div>
        <Link
          href={signUpHref()}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-md bg-card px-6 text-base font-semibold text-primary transition-colors hover:bg-primary-light sm:w-auto"
        >
          {CTA_LABEL}
        </Link>
      </Container>
    </section>
  );
}
