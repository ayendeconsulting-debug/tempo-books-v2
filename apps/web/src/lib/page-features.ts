import { hasFeature, type Feature, type Plan } from '@tempo/core';

/**
 * Which plan feature each app page belongs to (Phase 40.3). Menus hide
 * pages the plan doesn't include, and the app layout shows an upgrade
 * prompt instead of the page if someone opens it directly.
 * Longest prefix wins. Pages not listed are on every plan.
 */
const PAGE_FEATURES: [string, Feature][] = [
  ['/transactions/journal-entries', 'ledger'],
  ['/accounts', 'ledger'],
  ['/invoices', 'invoices'],
  ['/ar-ap', 'bills'],
  ['/recurring', 'recurring_entries'],
  ['/payroll', 'payroll'],
  ['/reports/income-statement', 'reports'],
  ['/reports/balance-sheet', 'reports'],
  ['/reports/trial-balance', 'reports'],
  ['/reports/general-ledger', 'reports'],
  ['/reports/hst', 'hst'],
  ['/reports/receipt-export', 'receipts'],
  ['/year-end', 'year_end'],
  ['/tax', 'hst'],
  ['/cca', 'cca'],
  ['/settings/fiscal-year-lock', 'fiscal_lock'],
  ['/settings/audit-log', 'audit_log'],
  ['/freelancer/mileage', 'mileage'],
  ['/freelancer/vehicles', 'mileage'],
  ['/personal/vehicles', 'mileage'],
  ['/freelancer/tax', 't2125'],
  ['/freelancer/goals', 'goals'],
  ['/personal/goals', 'goals'],
  ['/freelancer/categories', 'budgets'],
  ['/personal/budget', 'budgets'],
  ['/personal/networth', 'net_worth'],
  ['/personal/recurring', 'upcoming_payments'],
  ['/personal/reminders', 'upcoming_payments'],
];

export function featureForPath(pathname: string): Feature | null {
  let best: [string, Feature] | null = null;
  for (const entry of PAGE_FEATURES) {
    const [prefix] = entry;
    if ((pathname === prefix || pathname.startsWith(prefix + '/')) && (!best || prefix.length > best[0].length)) best = entry;
  }
  return best ? best[1] : null;
}

/** Can this plan open the page? A null plan (platform admin, loading) shows everything. */
export function canOpenPath(plan: Plan | null | undefined, pathname: string, showAll = false): boolean {
  if (showAll) return true;
  const feature = featureForPath(pathname);
  return !feature || hasFeature(plan ?? null, feature);
}
