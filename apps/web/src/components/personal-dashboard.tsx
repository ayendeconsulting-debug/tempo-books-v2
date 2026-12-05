'use client';

import Link from 'next/link';
import {
  BudgetCategoryWithSpending, SavingsGoalWithProgress,
  NetWorthResult, PersonalCashflow, Business,
  ConfirmedRecurring, UpcomingRemindersResult,
} from '@/types';
import { formatCurrency, cn } from '@/lib/utils';
import { UpcomingRemindersWidget } from '@/components/upcoming-reminders-widget';
import { AlertCircle, ChevronRight } from 'lucide-react';

interface PersonalDashboardProps {
  budgetCategories:   BudgetCategoryWithSpending[];
  savingsGoals:       SavingsGoalWithProgress[];
  netWorth:           NetWorthResult | null;
  cashflow:           PersonalCashflow | null;
  business:           Business | null;
  confirmedRecurring: ConfirmedRecurring[];
  upcomingReminders:  UpcomingRemindersResult | null;
}

function calcMonthlyEquivalent(amount: number, frequency: string): number {
  switch (frequency) {
    case 'weekly':    return amount * 4.33;
    case 'monthly':   return amount;
    case 'quarterly': return amount / 3;
    case 'annually':  return amount / 12;
    default:          return amount;
  }
}

export function PersonalDashboard({
  budgetCategories, savingsGoals, netWorth,
  cashflow, business, confirmedRecurring, upcomingReminders,
}: PersonalDashboardProps) {
  const moneyIn  = Number(cashflow?.money_in  ?? 0);
  const moneyOut = Number(cashflow?.money_out ?? 0);

  const totalMonthlyTarget    = budgetCategories.reduce((s, c) => s + (c.monthly_target ?? 0), 0);
  const totalSpent            = budgetCategories.reduce((s, c) => s + c.spent_this_month, 0);
  const overBudgetCount       = budgetCategories.filter((c) => c.over_budget).length;
  const activeGoals           = savingsGoals.filter((g) => g.status === 'active');
  const totalMonthlyRecurring = confirmedRecurring.reduce(
    (s, c) => s + calcMonthlyEquivalent(c.amount, c.frequency), 0,
  );
  const dueSoonItems = upcomingReminders?.reminders.filter((r) => r.is_due_soon) ?? [];
  const monthName    = new Date().toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });

  return (
    <div className="p-4 md:p-6 max-w-screen-xl">

      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold text-foreground">
          {business?.name ?? 'My Finances'}
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          {new Date().toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </p>
      </div>

      {/* Alerts */}
      {upcomingReminders?.balance_warning && (
        <div className="mb-4 flex items-start gap-3 bg-accent-red-muted border border-accent-red/20 rounded-xl px-4 py-3">
          <AlertCircle className="w-5 h-5 text-accent-red flex-shrink-0 mt-0.5" />
          <p className="text-sm font-medium text-accent-red flex-1">
            Balance may be insufficient &mdash; {formatCurrency(upcomingReminders.total_due_7_days)} due in 7 days.
          </p>
          <Link href="/personal/reminders" className="text-xs text-accent-red underline flex-shrink-0">Review</Link>
        </div>
      )}
      {overBudgetCount > 0 && (
        <div className="mb-4 flex items-start gap-3 bg-accent-amber-muted border border-accent-amber/20 rounded-xl px-4 py-3">
          <AlertCircle className="w-5 h-5 text-accent-amber flex-shrink-0 mt-0.5" />
          <p className="text-sm font-medium text-accent-amber flex-1">
            {overBudgetCount} budget {overBudgetCount === 1 ? 'category is' : 'categories are'} over target.
          </p>
          <Link href="/personal/budget" className="text-xs text-accent-amber underline flex-shrink-0">Review</Link>
        </div>
      )}

      {/* Hero money flow */}
      <div className="grid grid-cols-2 gap-3 mb-6">
        <div className="rounded-2xl bg-card border border-border p-4 md:p-5" style={{ borderLeft: '3px solid var(--de-accent-teal)', borderRadius: '0 1rem 1rem 0' }}>
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Money in</p>
          <p className="text-3xl font-bold text-accent-teal tabular-nums">{formatCurrency(moneyIn)}</p>
          <p className="text-xs text-muted-foreground mt-1">{monthName}</p>
        </div>
        <div className="rounded-2xl bg-card border border-border p-4 md:p-5" style={{ borderLeft: '3px solid var(--de-accent-coral)', borderRadius: '0 1rem 1rem 0' }}>
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Money out</p>
          <p className="text-3xl font-bold text-accent-coral tabular-nums">{formatCurrency(moneyOut)}</p>
          <p className="text-xs text-muted-foreground mt-1">{monthName}</p>
        </div>
      </div>

      {/* Net worth hero */}
      {netWorth && (
        <Link href="/personal/networth" className="block mb-6">
          <div className="rounded-2xl bg-card border border-border p-4 md:p-5 hover:bg-card-hover transition-colors duration-150" style={{ borderLeft: '3px solid var(--de-accent-blue)', borderRadius: '0 1rem 1rem 0' }}>
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Net worth</p>
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            </div>
            <p className={cn('text-4xl font-bold tabular-nums mb-3', netWorth.net_worth >= 0 ? 'text-accent-blue' : 'text-accent-red')}>
              {formatCurrency(netWorth.net_worth)}
            </p>
            <div className="flex gap-6">
              <div>
                <p className="text-xs text-muted-foreground mb-0.5">Assets</p>
                <p className="text-sm font-semibold text-accent-teal">{formatCurrency(netWorth.total_assets)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-0.5">Liabilities</p>
                <p className="text-sm font-semibold text-accent-coral">{formatCurrency(netWorth.total_liabilities)}</p>
              </div>
              {netWorth.plaid_assets.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">Accounts</p>
                  <p className="text-sm font-semibold text-foreground">
                    {netWorth.plaid_assets.length + netWorth.plaid_liabilities.length} connected
                  </p>
                </div>
              )}
            </div>
          </div>
        </Link>
      )}

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

        {/* Left column */}
        <div className="col-span-1 lg:col-span-2 flex flex-col gap-4">

          {/* Budget vs Actual */}
          <div className="rounded-2xl bg-card border border-border p-4 md:p-5" style={{ borderLeft: '3px solid var(--de-accent-amber)', borderRadius: '0 1rem 1rem 0' }}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">Budget &mdash; {monthName}</h2>
                {totalMonthlyTarget > 0 && (
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {formatCurrency(totalSpent)} of {formatCurrency(totalMonthlyTarget)} spent
                  </p>
                )}
              </div>
              <Link href="/personal/budget" className="text-xs text-accent-teal font-medium flex items-center gap-0.5 hover:underline">
                Manage <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {budgetCategories.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                <Link href="/personal/budget" className="text-accent-teal underline">Set up your budget</Link>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {budgetCategories.slice(0, 8).map((cat) => (
                  <EmmaBudgetBar key={cat.id} category={cat} />
                ))}
                {budgetCategories.length > 8 && (
                  <Link href="/personal/budget" className="text-xs text-muted-foreground hover:text-accent-teal text-center pt-1">
                    +{budgetCategories.length - 8} more &rarr;
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Recurring payments */}
          {confirmedRecurring.length > 0 && (
            <div className="rounded-2xl bg-card border border-border p-4 md:p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Recurring payments</h2>
                  <p className="text-sm text-muted-foreground mt-0.5">{formatCurrency(totalMonthlyRecurring)}/mo total</p>
                </div>
                <Link href="/personal/recurring" className="text-xs text-accent-teal font-medium flex items-center gap-0.5 hover:underline">
                  See all <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="flex flex-col divide-y divide-border">
                {confirmedRecurring.slice(0, 5).map((item) => (
                  <div key={item.key} className="flex items-center justify-between py-2.5">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                        <span className="text-xs font-bold text-muted-foreground">
                          {item.merchant.slice(0, 2).toUpperCase()}
                        </span>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">{item.merchant}</p>
                        <p className="text-xs text-muted-foreground capitalize">{item.frequency}</p>
                      </div>
                    </div>
                    <span className="text-sm font-semibold text-accent-coral">-{formatCurrency(item.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-4">

          {/* Savings Goals */}
          <div className="rounded-2xl bg-card border border-border p-4 md:p-5" style={{ borderLeft: '3px solid var(--de-accent-teal)', borderRadius: '0 1rem 1rem 0' }}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-foreground">Savings goals</h2>
              <Link href="/personal/goals" className="text-xs text-accent-teal font-medium flex items-center gap-0.5 hover:underline">
                Manage <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {activeGoals.length === 0 ? (
              <div className="py-4 text-center text-sm text-muted-foreground">
                <Link href="/personal/goals" className="text-accent-teal underline">Add a savings goal</Link>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {activeGoals.slice(0, 3).map((goal) => (
                  <EmmaGoalCard key={goal.id} goal={goal} />
                ))}
              </div>
            )}
          </div>

          {/* Upcoming Payments */}
          <div className="rounded-2xl bg-card border border-border p-4 md:p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-foreground">Upcoming</h2>
                {dueSoonItems.length > 0 && (
                  <span className="text-[10px] font-bold text-accent-amber bg-accent-amber-muted border border-accent-amber/20 px-1.5 py-0.5 rounded-full">
                    {dueSoonItems.length} due soon
                  </span>
                )}
              </div>
              <Link href="/personal/reminders" className="text-xs text-accent-teal font-medium flex items-center gap-0.5 hover:underline">
                View all <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <UpcomingRemindersWidget data={upcomingReminders} compact />
          </div>
        </div>
      </div>
    </div>
  );
}

/* Sub-components */

function EmmaBudgetBar({ category }: { category: BudgetCategoryWithSpending }) {
  const pct       = category.percentage_spent ?? 0;
  const hasTarget = category.monthly_target != null;
  const isOver    = category.over_budget;
  const isWarn    = !isOver && pct >= 80;
  const barColor  = isOver ? 'bg-accent-red' : isWarn ? 'bg-accent-amber' : 'bg-accent-teal';

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: category.color ?? 'hsl(var(--primary))' }} />
          <span className="text-sm font-medium text-foreground truncate">{category.name}</span>
          {isOver && <span className="text-[10px] font-bold text-accent-red uppercase flex-shrink-0">Over</span>}
          {isWarn && <span className="text-[10px] font-bold text-accent-amber uppercase flex-shrink-0">Almost</span>}
        </div>
        <div className="text-sm font-medium flex-shrink-0 ml-3">
          <span className={isOver ? 'text-accent-red' : 'text-foreground'}>
            {formatCurrency(category.spent_this_month)}
          </span>
          {hasTarget && (
            <span className="text-muted-foreground text-xs">
              {' '}/ {formatCurrency(category.monthly_target!)}
            </span>
          )}
        </div>
      </div>
      {hasTarget && (
        <div className="h-3 bg-muted rounded-full overflow-hidden">
          <div className={cn('h-full rounded-full transition-all', barColor)}
            style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
      )}
    </div>
  );
}

function EmmaGoalCard({ goal }: { goal: SavingsGoalWithProgress }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-foreground truncate">{goal.name}</span>
        <span className="text-sm font-bold text-accent-teal flex-shrink-0 ml-2">
          {goal.percentage_complete.toFixed(0)}%
        </span>
      </div>
      <div className="h-3 bg-muted rounded-full overflow-hidden mb-2">
        <div className="h-full bg-accent-teal rounded-full transition-all"
          style={{ width: `${goal.percentage_complete}%` }} />
      </div>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{formatCurrency(Number(goal.current_amount))} saved</span>
        <span>Goal: {formatCurrency(Number(goal.target_amount))}</span>
      </div>
    </div>
  );
}
