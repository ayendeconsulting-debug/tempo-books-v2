/**
 * Phase 40.10 — sample data mode.
 *
 * A realistic example business per plan, built here in memory and NEVER
 * written to the database. When a business turns sample mode on, the web app
 * shows these numbers on Home, in the Autopilot review and on the income
 * statement and balance sheet, with a banner and every write action turned
 * off. Real reports, exports, tax figures, Ask Tempo and admin numbers read
 * the real tables only, so sample numbers can never reach them.
 */
import type { Plan } from './plans';

export const SAMPLE_ID_PREFIX = 'sample-';

export interface SampleMonth { month: string; label: string; money_in: number; money_out: number }

export interface SampleHome {
  ledger: boolean;
  period: { label: string; start: string; end: string };
  money_in: number;
  money_out: number;
  net: number;
  months: SampleMonth[];
  to_review: number;
}

export interface SampleReviewGroup {
  merchant_key: string;
  merchant: string;
  count: number;
  total: number;
  score: number;
  choice: { kind: 'category' | 'personal' } | null;
  choice_label: string | null;
  held: string[];
  reason: string | null;
  ids: string[];
  latest: { id: string; date: string; description: string; amount: number };
}

export interface SampleAutoPosted {
  id: string; date: string; description: string; merchant: string; amount: number;
  score: number | null; choice_label: string | null; can_undo: boolean;
}

export interface SampleReview {
  settings: { mode: 'suggest' | 'auto'; paused_reason: null; paused_at: null };
  suggestions: SampleReviewGroup[];
  unknown: SampleReviewGroup[];
  auto_posted: SampleAutoPosted[];
  waiting: number;
}

export interface SampleLine { account_id: string; account_code: string; account_name: string; net_amount: number; balance: number }

export interface SampleIncomeStatement {
  start_date: string; end_date: string;
  revenue: SampleLine[]; expenses: SampleLine[];
  total_revenue: number; total_expenses: number; net_income: number;
}

export interface SampleBalanceSheet {
  as_of_date: string;
  assets: SampleLine[]; liabilities: SampleLine[]; equity: SampleLine[];
  total_assets: number; total_liabilities: number; total_equity: number;
  is_balanced: boolean;
}

export interface SampleBusiness {
  plan: Plan;
  name: string;
  description: string;
  home: SampleHome;
  review: SampleReview;
  incomeStatement: SampleIncomeStatement;
  balanceSheet: SampleBalanceSheet;
}

interface Profile {
  name: string;
  description: string;
  ledger: boolean;
  /** Typical month: money in / money out. */
  monthIn: number;
  monthOut: number;
  revenue: [string, string, number][]; // code, name, share of money in
  expenses: [string, string, number][]; // code, name, share of money out
  suggestions: [string, number, number, string, number][]; // merchant, amount, count, label, score
  unknown: [string, number][];
  posted: [string, number, string][];
  cash: number;
  receivable: number;
  equipment: number;
  card: number;
  taxOwing: number;
}

const PROFILES: Record<Plan, Profile> = {
  basic: {
    name: 'The Rivera household', description: 'Two adults, one salary and a side gig, renting in Toronto.',
    ledger: false, monthIn: 6400, monthOut: 5650,
    revenue: [['4000', 'Salary', 0.86], ['4100', 'Side gig', 0.14]],
    expenses: [['5000', 'Rent', 0.4], ['5100', 'Groceries', 0.16], ['5200', 'Transport', 0.09], ['5300', 'Dining out', 0.08], ['5400', 'Utilities and phone', 0.07], ['5500', 'Subscriptions', 0.03], ['5900', 'Everything else', 0.17]],
    suggestions: [['Loblaws', -142.37, 3, 'Groceries', 94], ['Presto', -50, 2, 'Transport', 91], ['Netflix', -20.99, 1, 'Subscriptions', 88]],
    unknown: [['E-transfer to J. Chen', -120], ['Amazon.ca', -64.18]],
    posted: [['Rogers', -95, 'Utilities and phone'], ['Payroll deposit', 2950, 'Salary'], ['Tim Hortons', -6.45, 'Dining out']],
    cash: 8200, receivable: 0, equipment: 0, card: 1340, taxOwing: 0,
  },
  pro: {
    name: 'Okafor Design Studio', description: 'A freelance designer with a home office, billing three regular clients.',
    ledger: true, monthIn: 9200, monthOut: 3900,
    revenue: [['4000', 'Design services', 0.82], ['4100', 'Workshops', 0.18]],
    expenses: [['5100', 'Software subscriptions', 0.12], ['5200', 'Home office', 0.22], ['5300', 'Vehicle and mileage', 0.14], ['5400', 'Meals (50%)', 0.06], ['5500', 'Phone and internet', 0.08], ['5600', 'Professional fees', 0.1], ['5900', 'Owner draws', 0.28]],
    suggestions: [['Adobe', -79.99, 2, 'Software subscriptions', 96], ['Petro-Canada', -68.4, 3, 'Vehicle and mileage', 89], ['Client payment: Lumen Co.', 2400, 1, 'Design services (Invoice #1042)', 93]],
    unknown: [['Costco', -212.55], ['E-transfer from M. Diaz', 650]],
    posted: [['Figma', -20, 'Software subscriptions'], ['Bell', -110, 'Phone and internet'], ['Uber Eats', -38.2, 'Personal']],
    cash: 14600, receivable: 4800, equipment: 3200, card: 1900, taxOwing: 2150,
  },
  business: {
    name: 'Maple Street Café', description: 'A neighbourhood café with five staff, a card terminal and two suppliers.',
    ledger: true, monthIn: 38500, monthOut: 33100,
    revenue: [['4000', 'Café sales', 0.9], ['4100', 'Catering', 0.1]],
    expenses: [['5000', 'Cost of goods sold', 0.34], ['5100', 'Wages', 0.33], ['5200', 'Rent', 0.14], ['5300', 'Utilities', 0.05], ['5400', 'Card processing fees', 0.03], ['5500', 'Repairs and maintenance', 0.04], ['5600', 'Marketing', 0.03], ['5900', 'Insurance', 0.04]],
    suggestions: [['Sysco', -1840.25, 2, 'Cost of goods sold', 95], ['Square deposit', 3120.4, 5, 'Café sales', 97], ['Toronto Hydro', -412.9, 1, 'Utilities', 90]],
    unknown: [['Home Depot', -286.13], ['E-transfer to K. Singh', -900]],
    posted: [['Moneris fees', -96.4, 'Card processing fees'], ['Enbridge', -238.1, 'Utilities'], ['Uber Eats payout', 1140.2, 'Café sales']],
    cash: 41800, receivable: 3600, equipment: 62000, card: 7400, taxOwing: 6900,
  },
};

const round = (n: number) => Math.round(n * 100) / 100;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** A gentle, fixed wobble per month so the chart looks real but never changes between loads. */
const WOBBLE = [0.94, 1.03, 0.97, 1.08, 0.99, 1.05];

/** Build the example business for a plan, relative to `today`. Pure and deterministic. */
export function buildSampleBusiness(plan: Plan, today: Date = new Date()): SampleBusiness {
  const p = PROFILES[plan];
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();

  const months: SampleMonth[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - i, 1));
    const w = WOBBLE[(d.getUTCMonth() + 6) % 6];
    months.push({
      month: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
      label: d.toLocaleDateString('en-CA', { month: 'short', timeZone: 'UTC' }),
      money_in: round(p.monthIn * w),
      money_out: round(p.monthOut * (2 - w) * 0.98 + p.monthOut * 0.02),
    });
  }
  const current = months[months.length - 1];
  const start = new Date(Date.UTC(y, m, 1));

  let n = 0;
  const id = () => `${SAMPLE_ID_PREFIX}${plan}-${++n}`;
  const day = (back: number) => iso(new Date(today.getTime() - back * 86_400_000));

  const group = (merchant: string, amount: number, count: number, label: string | null, score: number, back: number): SampleReviewGroup => {
    const ids = Array.from({ length: count }, id);
    return {
      merchant_key: merchant.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      merchant, count, total: round(amount * count), score,
      choice: label ? { kind: p.ledger ? 'category' : 'personal' } : null,
      choice_label: label, held: label ? ['Autopilot is set to suggest only'] : ['New merchant: Tempo has not seen it before'],
      reason: label ? 'Matched your earlier choices' : null,
      ids, latest: { id: ids[0], date: day(back), description: merchant.toUpperCase(), amount },
    };
  };

  const suggestions = p.suggestions.map(([mer, amt, cnt, label, score], i) => group(mer, amt, cnt, label, score, i + 1));
  const unknown = p.unknown.map(([mer, amt], i) => group(mer, amt, 1, null, 40, i + 2));
  const auto_posted: SampleAutoPosted[] = p.posted.map(([mer, amt, label], i) => ({
    id: id(), date: day(i + 1), description: mer.toUpperCase(), merchant: mer, amount: amt, score: 97, choice_label: label, can_undo: true,
  }));
  const waiting = [...suggestions, ...unknown].reduce((s, g) => s + g.count, 0);

  // Income statement: the year so far.
  const ytdMonths = m + 1;
  const ytdIn = round(p.monthIn * ytdMonths);
  const ytdOut = round(p.monthOut * ytdMonths);
  const line = (code: string, name: string, amount: number): SampleLine => ({
    account_id: `${SAMPLE_ID_PREFIX}${plan}-acct-${code}`, account_code: code, account_name: name, net_amount: amount, balance: amount,
  });
  const split = (rows: [string, string, number][], total: number) => {
    const lines = rows.map(([c, name, share]) => line(c, name, round(total * share)));
    const diff = round(total - lines.reduce((s, l) => s + l.net_amount, 0));
    if (lines.length && diff !== 0) { lines[0].net_amount = round(lines[0].net_amount + diff); lines[0].balance = lines[0].net_amount; }
    return lines;
  };
  const revenue = split(p.revenue, ytdIn);
  const expenses = split(p.expenses, ytdOut);
  const net_income = round(ytdIn - ytdOut);

  // Balance sheet: balanced by construction (owner's equity is the plug).
  const assets = [line('1000', 'Chequing', p.cash), ...(p.receivable ? [line('1200', 'Money owed to you', p.receivable)] : []), ...(p.equipment ? [line('1500', 'Equipment', p.equipment)] : [])];
  const liabilities = [line('2100', 'Credit card', p.card), ...(p.taxOwing ? [line('2200', 'HST/GST owing', p.taxOwing)] : [])];
  const total_assets = round(assets.reduce((s, l) => s + l.balance, 0));
  const total_liabilities = round(liabilities.reduce((s, l) => s + l.balance, 0));
  const equity = [line('3900', 'Earnings this year', net_income), line('3000', "Owner's equity", round(total_assets - total_liabilities - net_income))];
  const total_equity = round(equity.reduce((s, l) => s + l.balance, 0));

  return {
    plan,
    name: p.name,
    description: p.description,
    home: {
      ledger: p.ledger,
      period: { label: start.toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }), start: iso(start), end: iso(today) },
      money_in: current.money_in,
      money_out: current.money_out,
      net: round(current.money_in - current.money_out),
      months,
      to_review: waiting,
    },
    review: { settings: { mode: 'suggest', paused_reason: null, paused_at: null }, suggestions, unknown, auto_posted, waiting },
    incomeStatement: { start_date: `${y}-01-01`, end_date: iso(today), revenue, expenses, total_revenue: ytdIn, total_expenses: ytdOut, net_income },
    balanceSheet: {
      as_of_date: iso(today), assets, liabilities, equity, total_assets, total_liabilities, total_equity,
      is_balanced: round(total_assets - total_liabilities - total_equity) === 0,
    },
  };
}

/** Is this id one of the sample rows? Write paths refuse these. */
export function isSampleId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(SAMPLE_ID_PREFIX);
}

/**
 * Sample mode shows only while there is no real bank and no real
 * transactions. Real data always wins: it switches sample mode off.
 */
export function effectiveSampleMode(flag: boolean, hasRealData: boolean): { active: boolean; available: boolean; autoClear: boolean } {
  return { active: flag && !hasRealData, available: !hasRealData, autoClear: flag && hasRealData };
}
