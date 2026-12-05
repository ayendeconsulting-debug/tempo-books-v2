import { apiGet } from '@/lib/api';
import { NetWorthResult } from '@/types';
import { NetWorthTracker } from '@/components/net-worth-tracker';

async function getNetWorth(): Promise<NetWorthResult | null> {
  try { return await apiGet<NetWorthResult>('/personal/net-worth'); } catch { return null; }
}

export default async function NetWorthPage() {
  const netWorth = await getNetWorth();
  return (
    <div className="p-6 max-w-screen-lg">
      <div className="mb-6 pl-4" style={{ borderLeft: '3px solid hsl(var(--primary))' }}>
        <h1 className="text-xl font-semibold text-foreground">Net Worth</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Your total assets minus liabilities across all connected accounts.</p>
      </div>
      <NetWorthTracker netWorth={netWorth} />
    </div>
  );
}
