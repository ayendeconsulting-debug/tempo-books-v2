/**
 * Phase 40.10 — guided first steps: the setup checklist, first-visit page
 * tips and the "how do I..." screen guide used by Ask Tempo.
 *
 * One source of truth, next to the entitlements map. The API decides which
 * steps are done (from real data); the web app shows them; Ask Tempo and the
 * onboarding emails read the same list.
 */
import { hasFeature, type Feature, type Plan } from './plans';

export type SetupStepId =
  | 'connect_bank'
  | 'confirm_first_sorted'
  | 'set_budget'
  | 'create_goal'
  | 'payment_reminders'
  | 'mark_business_personal'
  | 'autopilot_mode'
  | 'first_invoice'
  | 'trip_or_receipt'
  | 'tax_estimate'
  | 'invite_accountant'
  | 'connect_business_accounts'
  | 'check_chart'
  | 'opening_balances'
  | 'hst_setup'
  | 'invoice_or_bill';

/**
 * How a step completes:
 *  - data:  the API finds it in real data (bank connected, invoice sent...).
 *  - visit: opening the screen is the step (e.g. "see your tax estimate").
 */
export type SetupCompletion = 'data' | 'visit';

export interface SetupStep {
  id: SetupStepId;
  title: string;
  subtitle: string;
  /** Button label. */
  cta: string;
  /** Deep link: the screen, with ?setup=<id> so the right panel opens. */
  href: string;
  completion: SetupCompletion;
  /** Optional steps never block "You're all set". */
  optional?: boolean;
  /** The plan feature the step's screen needs (checked against PLAN_FEATURES). */
  feature?: Feature;
  /** Shown in the onboarding nudge email: why this step matters. */
  why: string;
}

/** How many sorted transactions the "check your first ..." steps ask for. */
export const FIRST_REVIEW_TARGET = 10;

const S = {
  connect_bank: {
    id: 'connect_bank', title: 'Connect your bank', subtitle: 'Or import a statement file if you prefer.',
    cta: 'Connect bank', href: '/banks?setup=connect_bank', completion: 'data', feature: 'bank_sync',
    why: 'Once your bank is connected, Tempo brings in your transactions every day and sorts them for you.',
  },
  confirm_first_sorted: {
    id: 'confirm_first_sorted', title: 'Check your first sorted spending', subtitle: `Confirm the first ${FIRST_REVIEW_TARGET} so Tempo learns your categories.`,
    cta: 'Review spending', href: '/transactions?setup=confirm_first_sorted#review', completion: 'data', feature: 'auto_categories',
    why: 'Every confirm teaches Autopilot, so next month needs less of your time.',
  },
  set_budget: {
    id: 'set_budget', title: 'Set a monthly budget', subtitle: 'Pick a limit for at least one category.',
    cta: 'Set budget', href: '/personal/budget?setup=set_budget', completion: 'data', feature: 'budgets',
    why: 'A budget shows you where the month is going before it is gone.',
  },
  create_goal: {
    id: 'create_goal', title: 'Create a savings goal', subtitle: 'An emergency fund, a trip, a new laptop.',
    cta: 'Add goal', href: '/personal/goals?setup=create_goal', completion: 'data', feature: 'goals',
    why: 'A goal with a date turns saving into a simple monthly number.',
  },
  payment_reminders: {
    id: 'payment_reminders', title: 'Turn on payment reminders', subtitle: 'Confirm a bill Tempo found and we will remind you before it is due.',
    cta: 'See recurring bills', href: '/personal/recurring?setup=payment_reminders', completion: 'data', feature: 'upcoming_payments',
    why: 'Reminders mean no more surprise charges or late fees.',
  },
  mark_business_personal: {
    id: 'mark_business_personal', title: 'Mark business or personal', subtitle: `Sort your first ${FIRST_REVIEW_TARGET} transactions so Tempo learns the difference.`,
    cta: 'Start sorting', href: '/transactions?setup=mark_business_personal#review', completion: 'data', feature: 'business_split',
    why: 'Keeping business and personal apart is what makes your tax numbers right.',
  },
  autopilot_mode: {
    id: 'autopilot_mode', title: 'Choose how Autopilot works', subtitle: 'Suggest only, or post the ones it is sure about.',
    cta: 'Choose mode', href: '/settings?setup=autopilot_mode#autopilot', completion: 'data', feature: 'auto_categories',
    why: 'You decide how much Tempo does on its own. You can change it any time.',
  },
  first_invoice: {
    id: 'first_invoice', title: 'Send your first invoice', subtitle: 'Create one and email it to a client.',
    cta: 'Create invoice', href: '/invoices?setup=first_invoice', completion: 'data', feature: 'invoices',
    why: 'Invoices sent from Tempo match themselves to the payment when it lands.',
  },
  trip_or_receipt: {
    id: 'trip_or_receipt', title: 'Log a trip or upload a receipt', subtitle: 'Both lower your tax bill.',
    cta: 'Log a trip', href: '/freelancer/mileage?setup=trip_or_receipt', completion: 'data', feature: 'mileage',
    why: 'Trips and receipts are deductions. Logging them as you go saves a scramble in April.',
  },
  tax_estimate: {
    id: 'tax_estimate', title: 'See your tax set-aside', subtitle: 'How much to put aside from each payment.',
    cta: 'See estimate', href: '/freelancer/tax?setup=tax_estimate', completion: 'visit', feature: 't2125',
    why: 'Knowing your set-aside now means no surprise bill at tax time.',
  },
  invite_accountant: {
    id: 'invite_accountant', title: 'Invite your accountant', subtitle: 'Optional. They see your books without asking you for files.',
    cta: 'Invite', href: '/settings?setup=invite_accountant#team', completion: 'data', optional: true,
    why: 'Your accountant can see everything they need without asking you for files.',
  },
  connect_business_accounts: {
    id: 'connect_business_accounts', title: 'Connect business bank and cards', subtitle: 'Every account the business pays from. Or import statements.',
    cta: 'Connect accounts', href: '/banks?setup=connect_business_accounts', completion: 'data', feature: 'bank_sync',
    why: 'With every account connected, your books are complete and reconcile on their own.',
  },
  check_chart: {
    id: 'check_chart', title: 'Check your chart of accounts', subtitle: 'We set one up for you. Rename or add what you need.',
    cta: 'Open chart', href: '/accounts?setup=check_chart', completion: 'visit', feature: 'ledger',
    why: 'The chart of accounts is the list every transaction is sorted into.',
  },
  opening_balances: {
    id: 'opening_balances', title: 'Enter opening balances', subtitle: 'What each account held on your start date.',
    cta: 'Add balances', href: '/transactions/journal-entries?setup=opening_balances', completion: 'data', feature: 'ledger',
    why: 'Opening balances make your balance sheet match your bank from day one.',
  },
  hst_setup: {
    id: 'hst_setup', title: 'Add HST/GST number and filing period', subtitle: 'So Tempo can prepare your returns.',
    cta: 'Add tax details', href: '/settings?setup=hst_setup#tax', completion: 'data', feature: 'hst',
    why: 'With your number and filing period, Tempo tracks what you owe for each return.',
  },
  invoice_or_bill: {
    id: 'invoice_or_bill', title: 'Create your first invoice or bill', subtitle: 'Money owed to you, or money you owe.',
    cta: 'Create invoice', href: '/invoices?setup=invoice_or_bill', completion: 'data', feature: 'invoices',
    why: 'Tracking what you are owed and what you owe keeps cash flow in view.',
  },
} satisfies Record<SetupStepId, SetupStep>;

export const SETUP_STEP: Record<SetupStepId, SetupStep> = S;

/** The checklist for each plan, in order. */
export const SETUP_STEPS: Record<Plan, SetupStep[]> = {
  basic: [S.connect_bank, S.confirm_first_sorted, S.set_budget, S.create_goal, S.payment_reminders],
  pro: [S.connect_bank, S.mark_business_personal, S.autopilot_mode, S.first_invoice, S.trip_or_receipt, S.tax_estimate, S.invite_accountant],
  business: [S.connect_business_accounts, S.check_chart, S.opening_balances, S.hst_setup, S.invoice_or_bill, S.autopilot_mode, S.invite_accountant],
};

/** Steps a plan can actually open (every step's screen checked against the entitlements map). */
export function setupStepsFor(plan: Plan): SetupStep[] {
  return SETUP_STEPS[plan].filter((s) => !s.feature || hasFeature(plan, s.feature));
}

export function isSetupStepId(v: unknown): v is SetupStepId {
  return typeof v === 'string' && v in S;
}

export interface SetupStepState extends SetupStep {
  done: boolean;
  /** When the step was first seen done (ISO). */
  done_at: string | null;
}

export interface SetupProgress {
  plan: Plan;
  steps: SetupStepState[];
  /** Required steps done / required steps. */
  done: number;
  total: number;
  /** First open required step (then optional ones). */
  next: SetupStepId | null;
  /** Every required step done. */
  complete: boolean;
  hidden: boolean;
  /** The "You're all set" card was closed: the checklist never shows again. */
  finished: boolean;
  sample: SampleState;
}

export interface SampleState {
  /** Sample data is showing. */
  active: boolean;
  /** Sample data can be turned on (no real bank or transactions yet). */
  available: boolean;
}

/**
 * Pure summary of a plan's checklist from the set of done steps. Used by the
 * API (progress, journeys, admin) and covered by unit tests.
 */
export function summarizeSetup(plan: Plan, doneAt: Partial<Record<SetupStepId, string | null>>) {
  const steps: SetupStepState[] = setupStepsFor(plan).map((s) => ({ ...s, done: !!doneAt[s.id], done_at: doneAt[s.id] ?? null }));
  const required = steps.filter((s) => !s.optional);
  const done = required.filter((s) => s.done).length;
  const next = required.find((s) => !s.done)?.id ?? steps.find((s) => !s.done)?.id ?? null;
  return { steps, done, total: required.length, next, complete: required.length > 0 && done === required.length };
}

/* ── First-visit page tips ───────────────────────────────────────────────── */

export type TipPage = 'transactions' | 'reports' | 'invoices' | 'taxes' | 'autopilot';
export const TIP_PAGES: readonly TipPage[] = ['transactions', 'reports', 'invoices', 'taxes', 'autopilot'];

export interface PageTip {
  title: string;
  body: string;
  /** CSS selector of the element the tip points at on desktop (falls back to the page header). */
  anchor?: string;
}

/** Up to three short tips per page. */
export const PAGE_TIPS: Record<TipPage, PageTip[]> = {
  transactions: [
    { title: 'These were sorted for you', body: 'Autopilot sorts new transactions as they arrive. Ones it is unsure about wait at the top.', anchor: '#review' },
    { title: 'Tap a category to fix it', body: 'Change any category and Tempo learns. Next time it gets it right on its own.', anchor: '[data-tip="transactions-list"]' },
    { title: 'Auto-posted items can be undone', body: 'Open "Posted by Autopilot" and tap Undo. Nothing is ever locked in by mistake.', anchor: '#review' },
  ],
  reports: [
    { title: 'Always up to date', body: 'Reports are built from your books the moment you open them. No waiting for month end.' },
    { title: 'Pick any dates', body: 'Change the dates and tap Apply to see any month, quarter or year.', anchor: '[data-tip="report-dates"]' },
    { title: 'Export for your accountant', body: 'PDF or CSV, one tap. Ready to send.', anchor: '[data-tip="report-export"]' },
  ],
  invoices: [
    { title: 'Create, send, get paid', body: 'Send an invoice by email with a pay link. Tempo tracks when it is viewed and paid.', anchor: '[data-tip="invoice-new"]' },
    { title: 'Payments match themselves', body: 'When the money lands in your bank, Autopilot links it to the invoice.' },
    { title: 'Repeat invoices', body: 'Turn on "recurring" for a client you bill every month and Tempo sends it for you.' },
  ],
  taxes: [
    { title: 'Your tax numbers, live', body: 'Every sorted transaction updates what you owe. No year-end surprises.' },
    { title: 'HST/GST is tracked for you', body: 'Tax on sales and purchases is split out as you go, ready for your return.' },
    { title: 'Ask Tempo', body: 'Not sure about a number? Press Ctrl K and ask in plain words.' },
  ],
  autopilot: [
    { title: 'Rules sort for you', body: 'A rule says "when this, do that". Autopilot makes them as you confirm.' },
    { title: 'You stay in charge', body: 'Choose Suggest only or Auto-post in Settings. Change it any time.' },
    { title: 'Undo is always there', body: 'Anything Autopilot posted can be undone from the Transactions page.' },
  ],
};

/** Which tip page a path belongs to (null = no tips). */
export function tipPageFor(pathname: string): TipPage | null {
  if (pathname === '/transactions') return 'transactions';
  if (pathname.startsWith('/reports/') && pathname !== '/reports/hst' && pathname !== '/reports/receipt-export') return 'reports';
  if (pathname === '/invoices') return 'invoices';
  if (pathname === '/freelancer/tax' || pathname === '/reports/hst' || pathname === '/tax') return 'taxes';
  if (pathname === '/rules') return 'autopilot';
  return null;
}

/* ── Screen guide for Ask Tempo ──────────────────────────────────────────── */

export interface ScreenGuideEntry {
  task: string;
  href: string;
  feature?: Feature;
}

/** "How do I ..." answers: the exact screen for each common task. */
export const SCREEN_GUIDE: ScreenGuideEntry[] = [
  { task: 'Connect a bank account', href: '/banks?setup=connect_bank', feature: 'bank_sync' },
  { task: 'Import a bank statement file (CSV or PDF)', href: '/transactions/import', feature: 'bank_sync' },
  { task: 'Review and confirm sorted transactions', href: '/transactions#review' },
  { task: 'Create and send an invoice', href: '/invoices?setup=first_invoice', feature: 'invoices' },
  { task: 'Record a bill you owe', href: '/ar-ap', feature: 'bills' },
  { task: 'Set a monthly budget', href: '/personal/budget?setup=set_budget', feature: 'budgets' },
  { task: 'Create a savings goal', href: '/personal/goals?setup=create_goal', feature: 'goals' },
  { task: 'Turn on payment reminders', href: '/personal/recurring?setup=payment_reminders', feature: 'upcoming_payments' },
  { task: 'Choose how Autopilot works (Suggest or Auto)', href: '/settings#autopilot', feature: 'auto_categories' },
  { task: 'Create a sorting rule', href: '/rules' },
  { task: 'Log a business trip (mileage)', href: '/freelancer/mileage?setup=trip_or_receipt', feature: 'mileage' },
  { task: 'See the income tax set-aside estimate', href: '/freelancer/tax', feature: 't2125' },
  { task: 'Add the HST/GST number and filing period', href: '/settings#tax', feature: 'hst' },
  { task: 'See the HST/GST report', href: '/reports/hst', feature: 'hst' },
  { task: 'Edit the chart of accounts', href: '/accounts', feature: 'ledger' },
  { task: 'Enter opening balances', href: '/transactions/journal-entries?setup=opening_balances', feature: 'ledger' },
  { task: 'See the income statement (profit and loss)', href: '/reports/income-statement', feature: 'reports' },
  { task: 'See the balance sheet', href: '/reports/balance-sheet', feature: 'reports' },
  { task: 'Invite an accountant', href: '/settings#team' },
  { task: 'Refer a friend (they get 50% off)', href: '/settings#refer' },
  { task: 'Show or hide the getting started checklist', href: '/settings#help' },
];

export function screenGuideFor(plan: Plan | null): ScreenGuideEntry[] {
  return SCREEN_GUIDE.filter((e) => !e.feature || (plan ? hasFeature(plan, e.feature) : false));
}
