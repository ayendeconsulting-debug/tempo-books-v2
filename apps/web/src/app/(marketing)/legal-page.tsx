import Link from 'next/link';

interface Section {
  heading: string;
  body: string | React.ReactNode;
}

interface LegalPageProps {
  title: string;
  version: string;
  effectiveDate: string;
  lastUpdated: string;
  intro: string;
  sections: Section[];
  contactEmail?: string;
}

export function LegalPage({
  title,
  version,
  effectiveDate,
  lastUpdated,
  intro,
  sections,
  contactEmail = 'legal@gettempo.ca',
}: LegalPageProps) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">

      {/* ── Header ────────────────────────────────────────────────────── */}
      <div className="mb-10 pb-8 border-b border-border">
        <div className="inline-flex items-center gap-2 bg-primary-light text-primary-hover text-[13px] font-medium px-3 py-1 rounded-full mb-4">
          Version {version}
        </div>
        <h1 className="mb-3 text-[32px] font-bold leading-tight tracking-[-0.02em] text-foreground sm:text-[40px]">{title}</h1>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
          <span>Effective: {effectiveDate}</span>
          <span>Last updated: {lastUpdated}</span>
        </div>
        <p className="mt-4 text-[17px] leading-relaxed text-text-secondary">{intro}</p>
      </div>

      {/* ── Table of contents ─────────────────────────────────────────── */}
      <nav aria-label="Contents" className="mb-10 rounded-xl border border-border bg-card p-5 shadow-card">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
          Table of Contents
        </p>
        <ol className="space-y-1.5">
          {sections.map((s, i) => (
            <li key={i}>
              <a
                href={`#section-${i + 1}`}
                className="inline-flex min-h-9 items-center text-sm text-primary hover:underline underline-offset-2"
              >
                {i + 1}. {s.heading}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {/* ── Sections ──────────────────────────────────────────────────── */}
      <div className="space-y-10">
        {sections.map((s, i) => (
          <section key={i} id={`section-${i + 1}`}>
            <h2 className="text-lg font-semibold text-foreground mb-3 flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-primary-light text-primary-hover text-xs font-bold flex-shrink-0">
                {i + 1}
              </span>
              {s.heading}
            </h2>
            <div className="text-[15px] leading-relaxed text-text-secondary sm:pl-8">
              {typeof s.body === 'string'
                ? s.body.split('\n').map((line, j) =>
                    line.trim() ? (
                      <p key={j} className="mb-3">{line.trim()}</p>
                    ) : null
                  )
                : s.body}
            </div>
          </section>
        ))}
      </div>

      {/* ── Contact ───────────────────────────────────────────────────── */}
      <div className="mt-14 pt-8 border-t border-border">
        <p className="text-sm text-muted-foreground">
          Questions about this document?{' '}
          <a
            href={`mailto:${contactEmail}`}
            className="text-primary hover:underline underline-offset-2"
          >
            {contactEmail}
          </a>
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {[
            { label: 'Terms of Service', href: '/terms'        },
            { label: 'Terms of Use',     href: '/terms-of-use' },
            { label: 'Privacy Policy',   href: '/privacy'      },
            { label: 'Cookie Policy',    href: '/cookies'      },
          ].map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm text-text-secondary transition-colors hover:border-primary hover:text-primary"
            >
              {l.label}
            </Link>
          ))}
        </div>
      </div>

    </div>
  );
}
