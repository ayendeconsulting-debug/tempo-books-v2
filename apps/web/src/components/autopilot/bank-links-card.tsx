'use client';

import { useState, useTransition } from 'react';
import { Link2, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toastError, toastSuccess } from '@/lib/toast';
import { useIsAdmin } from '@/hooks/use-role';
import type { BankLink } from '@/lib/autopilot-types';
import { setBankLink } from '@/app/(app)/transactions/autopilot-actions';
import type { PickerAccount } from './choice-picker';

const selectCls = 'w-full min-h-10 text-sm border border-border rounded-lg px-3 py-2 outline-none focus:border-accent-teal bg-background text-foreground sm:w-72';

/**
 * Phase 40.8 — each connected bank or card account posts to one ledger
 * account, chosen once. Autopilot set these up at connect; change them here.
 */
export function BankLinksCard({ links, accounts }: { links: BankLink[]; accounts: PickerAccount[] }) {
  const isAdmin = useIsAdmin();
  const [rows, setRows] = useState(links);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  if (rows.length === 0) return null;
  const options = accounts.filter((a) => a.account_type === 'asset' || a.account_type === 'liability');

  function change(id: string, ledgerId: string) {
    setBusy(id);
    start(async () => {
      const r = await setBankLink(id, ledgerId);
      setBusy(null);
      if (!r.success) { toastError('Could not change the link', r.error); return; }
      setRows(r.data);
      toastSuccess('Ledger account updated', 'Waiting transactions from this account moved too.');
    });
  }

  return (
    <Card className="mx-4 my-6 sm:mx-6">
      <CardHeader className="flex-row items-center gap-2 pb-3">
        <Link2 className="h-4 w-4 text-muted-foreground" /><CardTitle>Where each account posts</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">Each bank or card account posts to one account in your books. We set these up when you connected; change one if it’s wrong.</p>
        <ul className="flex flex-col divide-y divide-border">
          {rows.map((l) => (
            <li key={l.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{l.name}{l.mask ? ` ••${l.mask}` : ''}</p>
                <p className="text-xs text-muted-foreground">{l.subtype ?? l.type ?? 'account'}</p>
              </div>
              <div className="flex items-center gap-2">
                {busy === l.id && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                <select aria-label={`Ledger account for ${l.name}`} value={l.ledger_account_id ?? ''} disabled={!isAdmin || busy === l.id}
                  onChange={(e) => e.target.value && change(l.id, e.target.value)} className={selectCls}>
                  {!l.ledger_account_id && <option value="">Choose…</option>}
                  {options.map((a) => <option key={a.id} value={a.id}>{a.account_code} {a.account_name}</option>)}
                </select>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
