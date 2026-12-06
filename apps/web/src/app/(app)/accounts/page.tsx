import { apiGet } from '@/lib/api';
import { Account } from '@/types';
import { AccountsManager } from '@/components/accounts-manager';
import { SetupVisit } from '@/components/onboarding/setup-visit';

async function getAccounts(): Promise<Account[]> {
  try {
    return await apiGet('/accounts');
  } catch {
    return [];
  }
}

export default async function AccountsPage() {
  const accounts = await getAccounts();
  // Phase 40.10: opening the chart completes "Check your chart of accounts".
  return (
    <>
      <SetupVisit step="check_chart" />
      <AccountsManager initialAccounts={accounts} />
    </>
  );
}
