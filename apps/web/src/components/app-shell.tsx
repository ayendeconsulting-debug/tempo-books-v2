'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { UserButton } from '@clerk/nextjs';
import { ArrowLeftRight, CheckCheck, Home, Menu, Sparkles } from 'lucide-react';
import { Logo, NavTree, Sidebar, ThemeToggle } from '@/components/sidebar';
import { AiChatWidget } from '@/components/ai-chat-widget';
import { BusinessSwitcher } from '@/components/business-switcher';
import { PageTips } from '@/components/onboarding/page-tips';
import { ASK_TEMPO_EVENT } from '@/components/onboarding/ask-tempo-card';
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from '@tempo/ui/sheet';
import { cn } from '@/lib/utils';
import { HOME_HREF } from '@/lib/nav';
import { BusinessMode } from '@/types';
import type { Plan } from '@tempo/core';

interface AppShellProps {
  mode: BusinessMode;
  plan: Plan | null;
  children: React.ReactNode;
}

/**
 * Phase 40.5c — app shell (Option A). Desktop: quiet grouped sidebar and
 * an AI assistant button in the header (Ctrl K / Cmd K). Phone: a bottom
 * bar (Home, Transactions, Review, Menu) and a menu sheet with the groups.
 */
export function AppShell({ mode, plan, children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [question, setQuestion] = useState<string | null>(null);
  const isMac = useSyncExternalStore(noopSubscribe, () => /Mac|iPhone|iPad/.test(navigator.platform), () => false);
  const pathname = usePathname();

  const onKey = useCallback((e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setAiOpen((v) => !v);
    } else if (e.key === 'Escape') {
      setAiOpen(false);
    }
  }, []);
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onKey]);

  // Phase 40.10: "Ask Tempo" buttons anywhere open the panel with a question.
  useEffect(() => {
    const onAsk = (e: Event) => {
      const q = (e as CustomEvent<{ question?: string }>).detail?.question;
      setQuestion(q?.trim() || null);
      setAiOpen(true);
    };
    window.addEventListener(ASK_TEMPO_EVENT, onAsk);
    return () => window.removeEventListener(ASK_TEMPO_EVENT, onAsk);
  }, []);

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <Sidebar mode={mode} plan={plan} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 flex-shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 md:px-6">
          <div className="md:hidden"><Logo mode={mode} /></div>
          <div className="hidden min-w-0 md:block"><BusinessSwitcher variant="header" /></div>
          <div className="flex flex-shrink-0 items-center gap-2">
            <button type="button" onClick={() => setAiOpen((v) => !v)} aria-expanded={aiOpen}
              aria-keyshortcuts="Control+K Meta+K"
              className={cn('flex min-h-[44px] items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium transition-colors',
                aiOpen ? 'bg-accent-teal-muted text-accent-teal' : 'text-foreground hover:bg-muted')}>
              <Sparkles className="h-4 w-4 text-accent-teal" aria-hidden="true" />
              <span className="hidden sm:inline">Ask Tempo</span>
              <span className="sr-only sm:hidden">Ask Tempo</span>
              <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground lg:inline">
                {isMac ? '⌘K' : 'Ctrl K'}
              </kbd>
            </button>
            <UserButton appearance={{ elements: { avatarBox: 'w-9 h-9' } }} />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
          {children}
        </main>
      </div>

      <BottomBar pathname={pathname} onMenu={() => setMenuOpen(true)} menuOpen={menuOpen} />

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="md:hidden" aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>Menu</SheetTitle>
          </SheetHeader>
          <div className="border-b border-border"><BusinessSwitcher /></div>
          <SheetBody className="px-3 py-2">
            <NavTree mode={mode} plan={plan} onNavigate={() => setMenuOpen(false)} />
          </SheetBody>
          <div className="border-t border-border px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <ThemeToggle />
          </div>
        </SheetContent>
      </Sheet>

      <AiChatWidget open={aiOpen} onOpenChange={setAiOpen} question={question} onQuestionSent={() => setQuestion(null)} />
      <PageTips />
    </div>
  );
}

const noopSubscribe = () => () => {};

function BottomBar({ pathname, onMenu, menuOpen }: { pathname: string; onMenu: () => void; menuOpen: boolean }) {
  const tabs = [
    { href: HOME_HREF, label: 'Home', icon: Home, active: pathname === HOME_HREF },
    { href: '/transactions', label: 'Transactions', icon: ArrowLeftRight, active: pathname === '/transactions' || pathname.startsWith('/transactions/') },
    { href: '/transactions#review', label: 'Review', icon: CheckCheck, active: false },
  ];
  return (
    <nav aria-label="Quick links"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      {tabs.map((t) => (
        <Link key={t.label} href={t.href} aria-current={t.active ? 'page' : undefined}
          className={cn('flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
            t.active ? 'text-accent-teal' : 'text-muted-foreground hover:text-foreground')}>
          <t.icon className="h-5 w-5" aria-hidden="true" />
          {t.label}
        </Link>
      ))}
      <button type="button" onClick={onMenu} aria-expanded={menuOpen} aria-haspopup="dialog"
        className={cn('flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
          menuOpen ? 'text-accent-teal' : 'text-muted-foreground hover:text-foreground')}>
        <Menu className="h-5 w-5" aria-hidden="true" />
        Menu
      </button>
    </nav>
  );
}
