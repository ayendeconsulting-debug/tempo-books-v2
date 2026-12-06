import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** One month of money in and out, oldest first. */
export interface HomeMonth {
  month: string; // YYYY-MM
  label: string; // Jul
  money_in: number;
  money_out: number;
}

export interface HomeSummary {
  ledger: boolean;
  period: { label: string; start: string; end: string };
  money_in: number;
  money_out: number;
  net: number;
  months: HomeMonth[];
  to_review: number;
}

export interface MonthRow {
  month: string;
  money_in: number | string;
  money_out: number | string;
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const round2 = (n: number) => Math.round(n * 100) / 100;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** First day of the month `back` months before `today` (UTC). */
export function monthStart(today: Date, back = 0): Date {
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 1));
}

/** The period the three Home numbers cover: year to date with books, this month without. */
export function homePeriod(today: Date, ledger: boolean): { label: string; start: string; end: string } {
  const start = ledger ? new Date(Date.UTC(today.getUTCFullYear(), 0, 1)) : monthStart(today);
  return { label: ledger ? `${today.getUTCFullYear()} so far` : 'This month', start: ymd(start), end: ymd(today) };
}

/**
 * Phase 40.5c — turn per-month rows into the Home numbers and the
 * 6-month chart. Missing months count as zero.
 */
export function buildHome(rows: MonthRow[], today: Date, ledger: boolean, toReview: number, chartMonths = 6): HomeSummary {
  const byMonth = new Map<string, { in: number; out: number }>();
  for (const r of rows) {
    const key = String(r.month).slice(0, 7);
    const cur = byMonth.get(key) ?? { in: 0, out: 0 };
    cur.in += Number(r.money_in) || 0;
    cur.out += Number(r.money_out) || 0;
    byMonth.set(key, cur);
  }

  const months: HomeMonth[] = [];
  for (let back = chartMonths - 1; back >= 0; back--) {
    const d = monthStart(today, back);
    const key = ymd(d).slice(0, 7);
    const v = byMonth.get(key) ?? { in: 0, out: 0 };
    months.push({ month: key, label: MONTH_LABELS[d.getUTCMonth()], money_in: round2(v.in), money_out: round2(v.out) });
  }

  const period = homePeriod(today, ledger);
  const startKey = period.start.slice(0, 7);
  const endKey = period.end.slice(0, 7);
  let moneyIn = 0;
  let moneyOut = 0;
  for (const [key, v] of byMonth) {
    if (key >= startKey && key <= endKey) { moneyIn += v.in; moneyOut += v.out; }
  }

  return {
    ledger,
    period,
    money_in: round2(moneyIn),
    money_out: round2(moneyOut),
    net: round2(moneyIn - moneyOut),
    months,
    to_review: toReview,
  };
}

/**
 * Phase 40.5c — data for the Home page: three numbers, one chart and
 * the count waiting for review. Books modes read posted journal lines;
 * personal mode (no ledger) reads bank transactions.
 */
@Injectable()
export class HomeService {
  constructor(private readonly dataSource: DataSource) {}

  async getHome(businessId: string, today = new Date()): Promise<HomeSummary> {
    const biz = await this.dataSource.query(`SELECT mode FROM businesses WHERE id = $1`, [businessId]);
    const ledger = (biz[0]?.mode ?? 'business') !== 'personal';
    const period = homePeriod(today, ledger);
    const chartStart = ymd(monthStart(today, 5));
    const from = period.start < chartStart ? period.start : chartStart;
    const to = ymd(today);

    const rows: MonthRow[] = ledger
      ? await this.dataSource.query(
          `SELECT to_char(je.entry_date, 'YYYY-MM') AS month,
                  COALESCE(SUM(CASE WHEN a.account_type = 'revenue' THEN jl.credit_amount - jl.debit_amount ELSE 0 END), 0) AS money_in,
                  COALESCE(SUM(CASE WHEN a.account_type = 'expense' THEN jl.debit_amount - jl.credit_amount ELSE 0 END), 0) AS money_out
             FROM journal_lines jl
             JOIN journal_entries je ON je.id = jl.journal_entry_id
             JOIN accounts a ON a.id = jl.account_id
            WHERE jl.business_id = $1
              AND je.status IN ('posted', 'locked')
              AND a.account_type IN ('revenue', 'expense')
              AND je.entry_date BETWEEN $2 AND $3
            GROUP BY 1`,
          [businessId, from, to],
        )
      : await this.dataSource.query(
          `SELECT to_char(transaction_date, 'YYYY-MM') AS month,
                  COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) AS money_in,
                  COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0) AS money_out
             FROM raw_transactions
            WHERE business_id = $1
              AND status != 'ignored'
              AND transaction_date BETWEEN $2 AND $3
            GROUP BY 1`,
          [businessId, from, to],
        );

    const pending = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM raw_transactions WHERE business_id = $1 AND status = 'pending'`,
      [businessId],
    );
    return buildHome(rows, today, ledger, Number(pending[0]?.n ?? 0));
  }
}
