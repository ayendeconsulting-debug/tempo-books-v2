'use client';
import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { UserButton } from '@clerk/nextjs';
import { Menu } from 'lucide-react';
import { Sidebar } from '@/components/sidebar';
import { AiChatWidget } from '@/components/ai-chat-widget';
import { BusinessMode } from '@/types';
import type { Plan } from '@tempo/core';

interface AppShellProps {
  mode: BusinessMode;
  plan: Plan | null;
  showAll?: boolean;
  children: React.ReactNode;
}

export function AppShell({ mode, plan, showAll = false, children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar
        mode={mode}
        plan={plan}
        showAll={showAll}
        isMobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top header bar */}
        <header className="h-14 border-b border-border bg-card flex items-center justify-between px-3 md:justify-end md:px-6 flex-shrink-0">
          {/* Hamburger – mobile only */}
          <button
            onClick={() => setMobileOpen(true)}
            className="md:hidden flex items-center justify-center w-12 h-12 rounded-xl hover:bg-accent active:bg-accent/80 transition-colors duration-150 touch-manipulation"
            aria-label="Open navigation menu"
          >
            <Menu className="w-6 h-6 text-foreground" />
          </button>
          {/* App name – mobile only */}
          <span className="md:hidden text-sm font-semibold text-foreground">Tempo</span>
          <UserButton appearance={{ elements: { avatarBox: 'w-9 h-9' } }} />
        </header>

        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
      <AiChatWidget />
    </div>
  );
}
