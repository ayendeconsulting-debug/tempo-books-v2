'use client';

import { useState, useCallback, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SetupFocus } from '@/components/onboarding/setup-focus';
import { notifySetupChanged } from '@/components/onboarding/setup-checklist';
import { usePlaidLink } from 'react-plaid-link';
import {
  Building2, Plus, Trash2, RefreshCw, CheckCircle2,
  AlertCircle, Loader2, CreditCard,
} from 'lucide-react';
import { PlaidItem, PlaidAccount } from '@/types';
import { createLinkToken, exchangeToken, disconnectBank, syncBank } from '@/app/(app)/banks/actions';
import { AdminOnly } from '@/components/admin-only';
import { toastSuccess, toastError } from '@/lib/toast';
import { Button } from '@tempo/ui/button';
import { Badge } from '@tempo/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@tempo/ui/card';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@tempo/ui/alert-dialog';
import { formatCurrency } from '@/lib/utils';

interface BankConnectionsProps {
  initialBanks: PlaidItem[];
  accountsByItem: Record<string, PlaidAccount[]>;
}

function PlaidLinkButton({ onSuccess }: { onSuccess: () => void }) {
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [loadingToken, setLoadingToken] = useState(false);
  const [exchanging, setExchanging] = useState(false);

  const { open, ready } = usePlaidLink({
    token: linkToken ?? '',
    onSuccess: async (publicToken, metadata) => {
      setExchanging(true);
      const institution = metadata.institution;
      const result = await exchangeToken(
        publicToken,
        institution?.name ?? 'Unknown Bank',
        institution?.institution_id ?? '',
      );
      setExchanging(false);
      if (result.success) {
        toastSuccess('Bank connected', institution?.name ?? 'Your bank account is now linked.');
        onSuccess();
      } else {
        toastError('Failed to connect bank', result.error ?? 'Please try again.');
      }
    },
    onExit: () => { setLinkToken(null); },
  });

  async function handleClick() {
    if (linkToken && ready) { open(); return; }
    setLoadingToken(true);
    const result = await createLinkToken();
    setLoadingToken(false);
    if (!result.success || !result.link_token) {
      toastError('Failed to initialize Plaid Link', result.error ?? 'Please try again.');
      return;
    }
    setLinkToken(result.link_token);
  }

  const stableOpen = useCallback(() => { if (ready && linkToken) open(); }, [ready, linkToken, open]);
  useState(() => { if (ready && linkToken) stableOpen(); });

  return (
    <Button onClick={handleClick} disabled={loadingToken || exchanging} className="flex items-center gap-2">
      {loadingToken || exchanging ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
      {exchanging ? 'Connecting…' : loadingToken ? 'Initializing…' : 'Connect Bank'}
    </Button>
  );
}

export function BankConnections({ initialBanks, accountsByItem }: BankConnectionsProps) {
  const router = useRouter();
  const [banks, setBanks] = useState<PlaidItem[]>(initialBanks);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);

  async function handleDisconnect(bank: PlaidItem) {
    setDisconnecting(bank.id);
    const result = await disconnectBank(bank.id);
    if (result.success) {
      setBanks((prev) => prev.filter((b) => b.id !== bank.id));
      toastSuccess('Bank disconnected', bank.institution_name);
    } else {
      toastError('Failed to disconnect bank', result.error ?? 'Please try again.');
    }
    setDisconnecting(null);
  }

  async function handleSync(bank: PlaidItem) {
    setSyncing(bank.id);
    const result = await syncBank(bank.id);
    if (result.success) {
      const { added = 0, modified = 0, removed = 0 } = result;
      const parts = [];
      if (added > 0) parts.push(`${added} new`);
      if (modified > 0) parts.push(`${modified} updated`);
      if (removed > 0) parts.push(`${removed} removed`);
      toastSuccess(`${bank.institution_name} synced`, parts.length > 0 ? parts.join(', ') : 'Already up to date');
      router.refresh();
    } else {
      toastError('Sync failed', result.error ?? 'Please try again.');
    }
    setSyncing(null);
  }

  return (
    <div className="p-6 max-w-screen-lg">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Bank Accounts</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Connect your bank accounts to automatically import transactions</p>
        </div>
        <AdminOnly>
          <PlaidLinkButton onSuccess={() => router.refresh()} />
        </AdminOnly>
      </div>

      {banks.length === 0 && (
        <SetupFocus steps={['connect_bank', 'connect_business_accounts']}>
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-14 h-14 rounded-full bg-accent-teal-muted flex items-center justify-center mb-4">
              <Building2 className="w-7 h-7 text-accent-teal" />
            </div>
            <h3 className="text-base font-semibold text-foreground mb-1">Your bank and card accounts will appear here</h3>
            <p className="text-sm text-muted-foreground max-w-sm mb-6">
              Connect once and every purchase and deposit comes in on its own each day, already sorted.
              Tempo can only read your transactions. It can never move money.
            </p>
            <AdminOnly fallback={<p className="text-sm text-muted-foreground">Contact your account owner to connect a bank.</p>}>
              <PlaidLinkButton onSuccess={() => { notifySetupChanged(); router.refresh(); }} />
              <Link href="/transactions/import" className="mt-3 inline-flex min-h-10 items-center text-sm font-medium text-accent-teal hover:underline">
                Prefer not to connect? Import a statement file
              </Link>
            </AdminOnly>
          </CardContent>
        </Card>
        </SetupFocus>
      )}

      {banks.length > 0 && (
        <div className="flex flex-col gap-4">
          {banks.map((bank) => {
            const accounts = accountsByItem[bank.id] ?? [];
            const isDisconnecting = disconnecting === bank.id;
            const isSyncing = syncing === bank.id;

            return (
              <Card key={bank.id}>
                <CardHeader className="flex-row items-center justify-between pb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-primary-light dark:bg-primary/20 flex items-center justify-center text-primary text-xs font-bold flex-shrink-0">
                      {bank.institution_name.slice(0, 3).toUpperCase()}
                    </div>
                    <div>
                      <CardTitle className="text-base">{bank.institution_name}</CardTitle>
                      <div className="flex items-center gap-2 mt-0.5">
                        <Badge variant={bank.status === 'active' ? 'classified' : 'destructive'}>
                          {bank.status === 'active'
                            ? <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />Connected</span>
                            : <span className="flex items-center gap-1"><AlertCircle className="w-3 h-3" />Error</span>}
                        </Badge>
                        {bank.last_synced_at && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <RefreshCw className="w-3 h-3" />
                            Synced {new Date(bank.last_synced_at).toLocaleDateString('en-CA', {
                              month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <AdminOnly>
                      <Button variant="outline" size="sm" onClick={() => handleSync(bank)}
                        disabled={isSyncing || isDisconnecting}
                        className="flex items-center gap-1.5 text-xs border-primary text-primary hover:bg-primary-light">
                        {isSyncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                        {isSyncing ? 'Syncing…' : 'Sync'}
                      </Button>

                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="sm" disabled={isDisconnecting || isSyncing}
                            className="text-muted-foreground hover:text-destructive hover:bg-destructive/10">
                            {isDisconnecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Disconnect {bank.institution_name}?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This will stop importing new transactions. Existing transactions and journal entries will not be affected.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDisconnect(bank)}
                              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">
                              Disconnect
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </AdminOnly>
                  </div>
                </CardHeader>

                {accounts.length > 0 && (
                  <CardContent className="pt-0">
                    <div className="border-t border-border pt-3">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Accounts</p>
                      <div className="flex flex-col gap-2">
                        {accounts.map((account) => (
                          <div key={account.id} className="flex items-center justify-between py-1.5">
                            <div className="flex items-center gap-2.5">
                              <CreditCard className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                              <div>
                                <div className="text-sm font-medium text-foreground">{account.name}</div>
                                <div className="text-xs text-muted-foreground capitalize">
                                  {account.type}{account.subtype ? ` · ${account.subtype}` : ''} · {account.currency_code}
                                </div>
                              </div>
                            </div>
                            <div className="text-right">
                              {account.current_balance != null && (
                                <div className="text-sm font-medium text-foreground">{formatCurrency(account.current_balance)}</div>
                              )}
                              {account.available_balance != null && (
                                <div className="text-xs text-muted-foreground">{formatCurrency(account.available_balance)} available</div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <p className="text-xs text-muted-foreground text-center mt-6">
        Bank connections are powered by Plaid. Tempo never stores your banking credentials.
      </p>
    </div>
  );
}
