import Link from 'next/link';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { label: 'Features', href: '/features' },
      { label: 'Pricing', href: '/pricing' },
      { label: "Who it's for", href: '/who-its-for' },
      { label: 'FAQ', href: '/faq' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'Partners', href: '/partners/apply' },
      { label: 'Contact', href: 'mailto:hello@gettempo.ca' },
      { label: 'Sign in', href: '/sign-in' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Privacy', href: '/privacy' },
      { label: 'Terms of Service', href: '/terms' },
      { label: 'Terms of Use', href: '/terms-of-use' },
      { label: 'Cookies', href: '/cookies' },
    ],
  },
];

export function MarketingFooter() {
  return (
    <footer className="bg-ink text-on-ink">
      <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
        <div className="flex flex-col gap-10 md:flex-row md:justify-between">
          <div className="max-w-xs">
            <p className="font-semibold text-card">Tempo Books</p>
            <p className="mt-2 text-sm leading-relaxed">
              Bookkeeping for Canadians: personal, self-employed and incorporated.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 sm:gap-12">
            {COLUMNS.map((col) => (
              <div key={col.title}>
                <p className="text-sm font-medium text-card">{col.title}</p>
                <ul className="mt-2 flex flex-col">
                  {col.links.map((l) => (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        className="inline-flex min-h-11 items-center text-sm hover:text-card hover:underline underline-offset-4"
                      >
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <p className="mt-10 border-t border-on-ink/20 pt-6 text-[13px]">
          &copy; {new Date().getFullYear()} Tempo Bookkeeping Inc. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
