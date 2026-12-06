import { apiGet } from '@/lib/api';
import { PlaidItem, PlaidAccount } from '@/types';
import { BankConnections } from '@/components/bank-connections';
import { BankLinksCard } from '@/components/autopilot/bank-links-card';
import { getBankLinks } from '@/app/(app)/transactions/autopilot-actions';
import type { Account, Business } from '@/types';

async function getBanks(): Promise<PlaidItem[]> {
  try {
    return await apiGet('/plaid/items');
  } catch {
    return [];
  }
}

async function getAccountsForItem(itemId: string): Promise<PlaidAccount[]> {
  try {
    return await apiGet(`/plaid/items/${itemId}/accounts`);
  } catch {
    return [];
  }
}

export default async function BanksPage() {
  const banks = await getBanks();

  // Fetch accounts for all banks in parallel
  const accountResults = await Promise.all(
    banks.map((bank) => getAccountsForItem(bank.id)),
  );

  // Build a map of itemId → accounts[]
  const accountsByItem: Record<string, PlaidAccount[]> = {};
  banks.forEach((bank, i) => {
    accountsByItem[bank.id] = accountResults[i];
  });

  // 40.8: bank → ledger account links (books plans only).
  const business = await apiGet<Business>('/businesses/me').catch(() => null);
  const ledger = (business?.mode ?? 'business') !== 'personal';
  const [links, ledgerAccounts] = ledger && banks.length
    ? await Promise.all([getBankLinks(), apiGet<Account[]>('/accounts?activeOnly=true').catch(() => [] as Account[])])
    : [null, [] as Account[]];

  return (
    <>
      <BankConnections
        initialBanks={banks}
        accountsByItem={accountsByItem}
      />
      {links?.success && <BankLinksCard links={links.data} accounts={ledgerAccounts} />}
    </>
  );
}
