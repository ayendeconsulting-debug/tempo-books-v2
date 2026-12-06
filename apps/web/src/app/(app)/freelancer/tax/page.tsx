import { apiGet } from '@/lib/api';
import { TaxEstimateResult } from '@/types';
import { TaxEstimateWidget } from '@/components/tax-estimate-widget';
import { SetupVisit } from '@/components/onboarding/setup-visit';

async function getTaxEstimate(): Promise<TaxEstimateResult | null> {
  try { return await apiGet<TaxEstimateResult>('/freelancer/tax-estimate'); } catch { return null; }
}

export default async function TaxEstimatePage() {
  const estimate = await getTaxEstimate();
  return (
    <div className="p-6 max-w-screen-lg">
      <div className="mb-6 pl-4" style={{ borderLeft: '3px solid hsl(var(--primary))' }}>
        <h1 className="text-xl font-semibold text-foreground">Tax Estimate</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Quarterly tax estimates based on your posted income and expenses.</p>
      </div>
      {/* Phase 40.10: seeing the estimate completes "See your tax set-aside". */}
      <SetupVisit step="tax_estimate" />
      <TaxEstimateWidget estimate={estimate} />
    </div>
  );
}
