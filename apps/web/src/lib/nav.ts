import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeftRight, BookOpen, Building2, Calculator, Car, ClipboardList, FileArchive, FileText, Filter,
  Landmark, Lock, PieChart, Receipt, RefreshCw, Scale, Settings, Tag, Target, TrendingUp, Upload, Users, Wand2,
  Bell, ArrowRightLeft, BarChart3, Wallet, Percent,
} from 'lucide-react';
import type { Plan } from '@tempo/core';
import { canOpenPath } from '@/lib/page-features';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface NavGroup {
  id: 'transactions' | 'sales' | 'reports' | 'taxes' | 'settings';
  label: string;
  icon: LucideIcon;
  items: NavItem[];
}

export const HOME_HREF = '/dashboard';

type Mode = 'business' | 'freelancer' | 'personal';

const reports: NavItem[] = [
  { href: '/reports/income-statement', label: 'Income statement', icon: TrendingUp },
  { href: '/reports/balance-sheet', label: 'Balance sheet', icon: Scale },
  { href: '/reports/trial-balance', label: 'Trial balance', icon: ClipboardList },
  { href: '/reports/general-ledger', label: 'General ledger', icon: BookOpen },
  { href: '/year-end', label: 'Year-end report', icon: Wand2 },
  { href: '/reports/receipt-export', label: 'Receipt export', icon: FileArchive },
];

const bookSettings: NavItem[] = [
  { href: '/settings', label: 'Settings', icon: Settings },
  { href: '/accounts', label: 'Chart of accounts', icon: BookOpen },
  { href: '/settings/fiscal-year-lock', label: 'Fiscal year lock', icon: Lock },
  { href: '/settings/audit-log', label: 'Audit log', icon: ClipboardList },
];

const salesAndBills: NavItem[] = [
  { href: '/invoices', label: 'Invoices', icon: FileText },
  { href: '/ar-ap', label: 'Bills and money owed', icon: ArrowRightLeft },
  { href: '/payroll', label: 'Payroll', icon: Users },
];

const salesTaxes: NavItem[] = [
  { href: '/reports/hst', label: 'HST / GST report', icon: Receipt },
  { href: '/tax', label: 'Tax codes', icon: Percent },
  { href: '/cca', label: 'CCA schedule', icon: Calculator },
];

/**
 * Phase 40.5c — the grouped menu (Option A). Home plus five groups.
 * Pages the plan doesn't include are dropped, and empty groups are hidden.
 */
const NAV: Record<Mode, NavGroup[]> = {
  business: [
    {
      id: 'transactions', label: 'Transactions', icon: ArrowLeftRight, items: [
        { href: '/transactions', label: 'All transactions', icon: ArrowLeftRight },
        { href: '/transactions/import', label: 'Import a file', icon: Upload },
        { href: '/banks', label: 'Bank accounts', icon: Building2 },
        { href: '/rules', label: 'Sorting rules', icon: Filter },
        { href: '/recurring', label: 'Recurring entries', icon: RefreshCw },
        { href: '/transactions/journal-entries', label: 'Journal entries', icon: BookOpen },
      ],
    },
    { id: 'sales', label: 'Sales and bills', icon: FileText, items: salesAndBills },
    { id: 'reports', label: 'Reports', icon: BarChart3, items: reports },
    { id: 'taxes', label: 'Taxes', icon: Receipt, items: salesTaxes },
    { id: 'settings', label: 'Settings', icon: Settings, items: bookSettings },
  ],
  freelancer: [
    {
      id: 'transactions', label: 'Transactions', icon: ArrowLeftRight, items: [
        { href: '/transactions', label: 'All transactions', icon: ArrowLeftRight },
        { href: '/transactions/import', label: 'Import a file', icon: Upload },
        { href: '/banks', label: 'Bank accounts', icon: Building2 },
        { href: '/rules', label: 'Sorting rules', icon: Filter },
        { href: '/freelancer/mileage', label: 'Mileage', icon: Car },
        { href: '/freelancer/vehicles', label: 'Vehicles', icon: Car },
        { href: '/recurring', label: 'Recurring entries', icon: RefreshCw },
        { href: '/transactions/journal-entries', label: 'Journal entries', icon: BookOpen },
      ],
    },
    { id: 'sales', label: 'Sales and bills', icon: FileText, items: salesAndBills },
    {
      id: 'reports', label: 'Reports', icon: BarChart3, items: [
        ...reports,
        { href: '/freelancer/categories', label: 'Categories and budgets', icon: Tag },
        { href: '/freelancer/goals', label: 'Savings goals', icon: Target },
      ],
    },
    {
      id: 'taxes', label: 'Taxes', icon: Receipt, items: [
        { href: '/freelancer/tax', label: 'Income tax estimate', icon: Calculator },
        ...salesTaxes,
      ],
    },
    { id: 'settings', label: 'Settings', icon: Settings, items: bookSettings },
  ],
  personal: [
    {
      id: 'transactions', label: 'Transactions', icon: ArrowLeftRight, items: [
        { href: '/transactions', label: 'All transactions', icon: ArrowLeftRight },
        { href: '/transactions/import', label: 'Import a file', icon: Upload },
        { href: '/banks', label: 'Bank accounts', icon: Building2 },
        { href: '/rules', label: 'Sorting rules', icon: Filter },
        { href: '/personal/recurring', label: 'Recurring payments', icon: RefreshCw },
        { href: '/personal/reminders', label: 'Upcoming payments', icon: Bell },
      ],
    },
    {
      id: 'reports', label: 'Reports', icon: BarChart3, items: [
        { href: '/personal/budget', label: 'Budget', icon: PieChart },
        { href: '/personal/goals', label: 'Savings goals', icon: Target },
        { href: '/personal/networth', label: 'Net worth', icon: Landmark },
        { href: '/personal/vehicles', label: 'Vehicles', icon: Car },
      ],
    },
    { id: 'settings', label: 'Settings', icon: Settings, items: [{ href: '/settings', label: 'Settings', icon: Wallet }] },
  ],
};

/** The menu for this mode and plan. */
export function navFor(mode: string | undefined, plan: Plan | null | undefined, showAll = false): NavGroup[] {
  const groups = NAV[(mode as Mode) in NAV ? (mode as Mode) : 'business'];
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => canOpenPath(plan, i.href, showAll)) }))
    .filter((g) => g.items.length > 0);
}

/** The menu item that best matches the current page (longest href wins). */
export function activeHref(groups: NavGroup[], pathname: string): string | null {
  let best: string | null = null;
  for (const g of groups) {
    for (const i of g.items) {
      if ((pathname === i.href || pathname.startsWith(i.href + '/')) && (!best || i.href.length > best.length)) best = i.href;
    }
  }
  return best;
}

/** Which group holds the current page. */
export function activeGroup(groups: NavGroup[], pathname: string): NavGroup['id'] | null {
  const href = activeHref(groups, pathname);
  return href ? groups.find((g) => g.items.some((i) => i.href === href))?.id ?? null : null;
}
