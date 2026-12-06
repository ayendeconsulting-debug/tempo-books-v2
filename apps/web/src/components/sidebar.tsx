'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useSyncExternalStore } from 'react';
import { ChevronRight, Home, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BusinessSwitcher } from '@/components/business-switcher';
import { AdminPortalLink } from '@/components/admin-portal-link';
import { DemoPortalLink } from '@/components/demo-portal-link';
import { useTheme } from '@/components/theme-provider';
import type { Plan } from '@tempo/core';
import { HOME_HREF, activeGroup, activeHref, navFor, type NavGroup } from '@/lib/nav';

interface NavProps {
  mode?: string;
  /** Live plan; pages it doesn't include are hidden. */
  plan?: Plan | null;
  /** Platform admins see every page. */
  showAll?: boolean;
}

const OPEN_KEY = 'tempo.nav.open';
const OPEN_EVENT = 'tempo-nav-open';

/** Which groups you opened or closed, kept in localStorage. */
function subscribeOpen(cb: () => void) {
  window.addEventListener(OPEN_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => { window.removeEventListener(OPEN_EVENT, cb); window.removeEventListener('storage', cb); };
}
function readOpenRaw(): string {
  try { return window.localStorage.getItem(OPEN_KEY) ?? '{}'; } catch { return '{}'; }
}
function parseOpen(raw: string): Record<string, boolean> {
  try { const v = JSON.parse(raw); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}

export function Logo({ mode }: { mode?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-primary">
        <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
          <rect x="1" y="10" width="3" height="5" rx="0.5" fill="white" opacity="0.5" />
          <rect x="6.5" y="7" width="3" height="8" rx="0.5" fill="white" opacity="0.75" />
          <rect x="12" y="3" width="3" height="12" rx="0.5" fill="white" />
        </svg>
      </div>
      <div>
        <div className="text-sm font-semibold leading-tight text-foreground">Tempo</div>
        <div className="text-[10px] uppercase leading-tight tracking-wider text-muted-foreground">
          {mode === 'freelancer' ? 'Freelancer' : mode === 'personal' ? 'Personal' : 'Bookkeeping'}
        </div>
      </div>
    </div>
  );
}

/**
 * Phase 40.5c — Home plus the collapsible groups. Used by the desktop
 * sidebar and the phone menu sheet. The group holding the current page
 * opens by itself; other groups remember whether you opened them.
 */
export function NavTree({ mode, plan = null, showAll = false, onNavigate, expandAll = false }: NavProps & { onNavigate?: () => void; expandAll?: boolean }) {
  const pathname = usePathname();
  const groups = useMemo(() => navFor(mode, plan, showAll), [mode, plan, showAll]);
  const current = activeHref(groups, pathname);
  const currentGroup = activeGroup(groups, pathname);
  const openRaw = useSyncExternalStore(subscribeOpen, readOpenRaw, () => '{}');
  const open = useMemo(() => parseOpen(openRaw), [openRaw]);

  function toggle(id: NavGroup['id'], isOpen: boolean) {
    const next = { ...parseOpen(readOpenRaw()), [id]: !isOpen };
    try { window.localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    window.dispatchEvent(new Event(OPEN_EVENT));
  }

  const homeActive = pathname === HOME_HREF;

  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      <Link href={HOME_HREF} onClick={onNavigate} aria-current={homeActive ? 'page' : undefined}
        className={cn(itemCls, 'px-2.5 font-medium', homeActive ? activeCls : 'text-foreground hover:bg-muted')}>
        <Home className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
        <span className="truncate">Home</span>
      </Link>

      {groups.map((g) => {
        const isOpen = expandAll || (open[g.id] ?? g.id === currentGroup);
        const holdsCurrent = g.id === currentGroup;
        const Icon = g.icon;
        const panelId = `nav-group-${g.id}`;
        if (!expandAll && g.items.length === 1) {
          // A group with one page is just a link.
          const only = g.items[0];
          const active = only.href === current;
          return (
            <Link key={g.id} href={only.href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
              className={cn(itemCls, 'px-2.5 font-medium', active ? activeCls : 'text-foreground hover:bg-muted')}>
              <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              <span className="truncate">{g.label}</span>
            </Link>
          );
        }
        return (
          <div key={g.id} className="flex flex-col">
            {expandAll ? (
              <p className="px-2.5 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</p>
            ) : (
              <button type="button" onClick={() => toggle(g.id, isOpen)} aria-expanded={isOpen} aria-controls={panelId}
                className={cn(itemCls, 'w-full px-2.5 text-left font-medium hover:bg-muted', holdsCurrent && !isOpen ? 'text-accent-teal' : 'text-foreground')}>
                <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate">{g.label}</span>
                <ChevronRight className={cn('h-4 w-4 flex-shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-90')} aria-hidden="true" />
              </button>
            )}
            {isOpen && (
              <div id={panelId} className={cn('flex flex-col gap-0.5', !expandAll && 'pb-1')}>
                {g.items.map((i) => {
                  const active = i.href === current;
                  return (
                    <Link key={i.href} href={i.href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
                      className={cn(itemCls, expandAll ? 'px-2.5' : 'pl-9 pr-2.5',
                        active ? activeCls : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                      {expandAll && <i.icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />}
                      <span className="truncate">{i.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

const itemCls = 'flex min-h-[44px] items-center gap-2.5 rounded-md py-2 text-sm transition-colors duration-150';
const activeCls = 'bg-accent-teal-muted font-semibold text-accent-teal';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button onClick={toggleTheme}
      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
      {theme === 'dark' ? <Sun className="h-4 w-4 flex-shrink-0" /> : <Moon className="h-4 w-4 flex-shrink-0" />}
      <span className="truncate">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
    </button>
  );
}

/** Desktop and tablet sidebar (md and up). Phones use the bottom bar and menu sheet. */
export function Sidebar({ mode = 'business', plan = null, showAll = false }: NavProps) {
  return (
    <aside className="hidden h-screen w-[220px] flex-shrink-0 flex-col border-r border-border bg-card md:flex">
      <div className="flex-shrink-0 border-b border-border px-4 py-5">
        <Logo mode={mode} />
      </div>
      <BusinessSwitcher />
      <div className="flex-1 overflow-y-auto px-2 py-3">
        <NavTree mode={mode} plan={plan} showAll={showAll} />
      </div>
      <AdminPortalLink />
      <DemoPortalLink />
      <div className="flex-shrink-0 border-t border-border px-2 py-2">
        <ThemeToggle />
      </div>
    </aside>
  );
}
