'use client';

import type { Account } from '@/types';
import { NewJEButton } from '@/components/manual-je-panel';
import { AdminOnly } from '@/components/admin-only';
import { useOpenedFor } from '@/hooks/use-setup-step';

/** Phase 40.10 — "Enter opening balances": opens a journal entry typed Opening Balance. */
export function OpeningBalancesButton({ accounts }: { accounts: Account[] }) {
  const open = useOpenedFor('opening_balances');
  return (
    <AdminOnly>
      <div className="flex flex-wrap items-center gap-2">
        <NewJEButton accounts={accounts} defaultOpen={open} defaultType="Opening Balance" label="Opening balances" />
        <NewJEButton accounts={accounts} />
      </div>
    </AdminOnly>
  );
}
