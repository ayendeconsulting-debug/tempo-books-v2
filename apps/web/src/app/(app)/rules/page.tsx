import { apiGet } from '@/lib/api';
import { hasFeature, isPlan } from '@tempo/core';
import type { Account, Business, BudgetCategoryWithSpending, TaxCode } from '@/types';
import { SortingRules } from '@/components/autopilot/sorting-rules';
import { getRules } from '@/app/(app)/transactions/autopilot-actions';

async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try { return await p; } catch { return fallback; }
}

/** Phase 40.8 — Sorting rules (the one rules engine). */
export default async function RulesPage() {
  const [rules, accounts, taxCodes, business, categories, sub] = await Promise.all([
    getRules(),
    safe(apiGet<Account[]>('/accounts?activeOnly=true'), []),
    safe(apiGet<TaxCode[]>('/tax/codes'), []),
    safe(apiGet<Business>('/businesses/me'), null),
    safe(apiGet<BudgetCategoryWithSpending[]>('/personal/budget-categories'), []),
    safe(apiGet<{ plan: string | null }>('/billing/subscription'), null),
  ]);
  const plan = isPlan(sub?.plan) ? sub!.plan : null;
  const ledger = (business?.mode ?? 'business') !== 'personal';

  return (
    <SortingRules
      rules={rules.success ? rules.data : []}
      ledger={ledger}
      accounts={accounts}
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      taxCodes={taxCodes.map((t) => ({ id: t.id, code: t.code, name: t.name }))}
      canSplit={ledger && (plan ? hasFeature(plan, 'business_split') : true)}
    />
  );
}
