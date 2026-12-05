'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import { Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BrandLink } from '@/components/marketing/brand';
import { CTA_LABEL, signUpHref } from '@/components/marketing/content';

const NAV_LINKS = [
  { label: 'Features', href: '/features' },
  { label: 'Pricing', href: '/pricing' },
  { label: "Who it's for", href: '/who-its-for' },
  { label: 'FAQ', href: '/faq' },
];

export function MarketingNav() {
  const { isSignedIn } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Close the phone menu on navigation and on Escape.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const primary = isSignedIn
    ? { href: '/dashboard', label: 'Go to dashboard' }
    : { href: signUpHref(), label: CTA_LABEL };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6">
        <BrandLink />

        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={pathname === l.href ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-11 items-center rounded-md px-3 text-[15px] transition-colors hover:text-foreground',
                pathname === l.href ? 'font-medium text-foreground' : 'text-text-secondary',
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {!isSignedIn && (
            <Link
              href="/sign-in"
              className="hidden min-h-11 items-center rounded-md px-3 text-[15px] text-foreground hover:bg-accent sm:inline-flex"
            >
              Sign in
            </Link>
          )}
          <Link
            href={primary.href}
            className="hidden min-h-11 items-center rounded-md bg-primary px-4 text-[15px] font-medium text-primary-foreground transition-colors hover:bg-primary-hover sm:inline-flex"
          >
            {primary.label}
          </Link>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="marketing-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md text-foreground hover:bg-accent lg:hidden"
          >
            {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <div id="marketing-menu" className="border-t border-border bg-card lg:hidden">
          <nav aria-label="Main" className="mx-auto flex max-w-[1200px] flex-col px-4 py-3 sm:px-6">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={pathname === l.href ? 'page' : undefined}
                className="flex min-h-12 items-center rounded-md px-3 text-base font-medium text-foreground hover:bg-accent"
              >
                {l.label}
              </Link>
            ))}
            <div className="mt-3 flex flex-col gap-2 border-t border-border pt-4 pb-1">
              {!isSignedIn && (
                <Link
                  href="/sign-in"
                  className="flex min-h-12 items-center justify-center rounded-md border border-control-border text-base font-medium text-foreground hover:bg-accent"
                >
                  Sign in
                </Link>
              )}
              <Link
                href={primary.href}
                className="flex min-h-12 items-center justify-center rounded-md bg-primary text-base font-medium text-primary-foreground hover:bg-primary-hover"
              >
                {primary.label}
              </Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
