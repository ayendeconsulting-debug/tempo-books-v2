'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { UserButton } from '@clerk/nextjs';
import { ExternalLink, Menu, Moon, Search, ShieldCheck, Sun } from 'lucide-react';
import { cn } from '@tempo/ui/utils';
import { useTheme } from '@tempo/ui/theme-provider';
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from '@tempo/ui/sheet';
import { NAV, activeHref } from '@/lib/nav';
import { ConfirmProvider } from './confirm';

const ENV = process.env.NEXT_PUBLIC_ADMIN_ENV ?? 'local';
const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3006';

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary shadow-card">
        <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
          <rect x="1" y="10" width="3" height="5" rx="0.5" fill="white" opacity="0.5" />
          <rect x="6.5" y="7" width="3" height="8" rx="0.5" fill="white" opacity="0.75" />
          <rect x="12" y="3" width="3" height="12" rx="0.5" fill="white" />
        </svg>
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold text-foreground">Tempo</span>
        <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">Admin console</span>
      </span>
    </Link>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const current = activeHref(pathname);
  return (
    <nav aria-label="Admin" className="flex flex-col gap-5">
      {NAV.map((g) => (
        <div key={g.id} className="flex flex-col gap-0.5">
          {g.label ? <p className="px-3 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70">{g.label}</p> : null}
          {g.items.map((i) => {
            const on = i.href === current;
            const Icon = i.icon;
            return (
              <Link key={i.href} href={i.href} onClick={onNavigate} aria-current={on ? 'page' : undefined}
                className={cn('group relative flex min-h-[36px] items-center gap-3 rounded-lg px-3 text-[13.5px] transition-colors lg:min-h-[34px]',
                  on ? 'bg-primary-light font-semibold text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
                {on ? <span className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-full bg-primary" aria-hidden="true" /> : null}
                <Icon className={cn('h-4 w-4 flex-shrink-0', on ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground')} aria-hidden="true" />
                <span className="truncate">{i.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function ThemeButton() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button type="button" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
      {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

function EnvBadge() {
  const prod = ENV === 'production';
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]',
      prod ? 'border-danger/30 bg-danger-light text-danger' : 'border-warning/30 bg-warning-light text-warning')}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {ENV}
    </span>
  );
}

/** Jump to a customer search from anywhere ("/" focuses it). */
function GlobalSearch() {
  const router = useRouter();
  const ref = React.useRef<HTMLInputElement>(null);
  const [q, setQ] = React.useState('');
  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (e.key === '/' && t && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        ref.current?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <form role="search" className="relative hidden w-full max-w-sm md:block"
      onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/customers?q=${encodeURIComponent(q.trim())}`); }}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a business, email or org id"
        aria-label="Find a customer"
        className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/20" />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-border bg-card px-1.5 text-[11px] text-muted-foreground">/</kbd>
    </form>
  );
}

/**
 * Phase 40.7 — admin console frame. Desktop: fixed grouped sidebar and a
 * slim top bar (search, environment, theme, account). Phones and tablets:
 * a menu button opens the same navigation in a sheet.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const [menu, setMenu] = React.useState(false);
  return (
    <ConfirmProvider>
      <div className="flex h-dvh overflow-hidden bg-background">
        <aside className="hidden w-[248px] flex-shrink-0 flex-col border-r border-border bg-card lg:flex">
          <div className="flex h-16 flex-shrink-0 items-center px-5"><Brand /></div>
          <div className="flex-1 overflow-y-auto px-3 py-3 [scrollbar-width:thin]"><NavList /></div>
          <div className="flex-shrink-0 space-y-2 border-t border-border p-3">
            <a href={WEB_URL} target="_blank" rel="noreferrer"
              className="flex min-h-[34px] items-center gap-3 rounded-lg px-3 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
              <ExternalLink className="h-4 w-4" aria-hidden="true" />Open customer app
            </a>
            <div className="flex items-center gap-2.5 rounded-lg bg-success-light/60 px-3 py-2 text-[11.5px] leading-tight text-success">
              <ShieldCheck className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              <span><span className="block font-semibold">Two-step verified</span><span className="text-success/80">Every change is logged</span></span>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="flex h-16 flex-shrink-0 items-center gap-3 border-b border-border bg-card/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-card/70 sm:px-6">
            <button type="button" onClick={() => setMenu(true)} aria-label="Open menu" aria-haspopup="dialog" aria-expanded={menu}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-foreground hover:bg-accent lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden"><Brand /></div>
            <GlobalSearch />
            <div className="ml-auto flex items-center gap-2">
              <EnvBadge />
              <ThemeButton />
              <UserButton appearance={{ elements: { avatarBox: 'h-8! w-8!' } }} />
            </div>
          </header>
          <main className="flex-1 overflow-y-auto overflow-x-hidden pb-[env(safe-area-inset-bottom)]">{children}</main>
        </div>

        <Sheet open={menu} onOpenChange={setMenu}>
          <SheetContent side="left" className="max-w-[300px] lg:hidden" aria-describedby={undefined}>
            <SheetHeader><SheetTitle className="sr-only">Menu</SheetTitle><Brand /></SheetHeader>
            <SheetBody className="px-3 py-4"><NavList onNavigate={() => setMenu(false)} /></SheetBody>
          </SheetContent>
        </Sheet>
      </div>
    </ConfirmProvider>
  );
}
