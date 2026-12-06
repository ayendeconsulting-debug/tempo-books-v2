/**
 * Phase 40.8 — map a category hint (vendor library category or the bank's
 * own category from Plaid) to one of this business's accounts or spending
 * categories, by name. Pure.
 */

interface HintMap {
  /** Ledger account name patterns, best first. */
  account: RegExp[];
  /** Personal spending category name patterns, best first. */
  category: RegExp[];
  /** True when this is usually personal spending for a business. */
  personal?: boolean;
  /** Money in: revenue-type hint. */
  income?: boolean;
}

const HINTS: Record<string, HintMap> = {
  meals: { account: [/meal|entertain/i, /food/i], category: [/dining|restaurant|eating out|food/i] },
  food_and_drink: { account: [/meal|entertain/i, /food/i], category: [/dining|restaurant|eating out|food/i] },
  groceries: { account: [/grocer/i], category: [/grocer/i, /food/i], personal: true },
  retail: { account: [/office|supplies/i], category: [/shopping|retail/i] },
  general_merchandise: { account: [/office|supplies/i], category: [/shopping|retail/i] },
  software: { account: [/software|subscription/i, /computer|tech/i], category: [/subscription/i] },
  subscription: { account: [/software|subscription/i], category: [/subscription/i, /entertain/i] },
  professional: { account: [/professional|legal|accounting/i], category: [/service/i] },
  general_services: { account: [/professional|service/i], category: [/service/i] },
  healthcare: { account: [/medical|health/i], category: [/health|medical/i], personal: true },
  medical: { account: [/medical|health/i], category: [/health|medical/i], personal: true },
  transportation: { account: [/travel|transport|vehicle|auto/i], category: [/transport|car|auto/i] },
  fuel: { account: [/fuel|gas|vehicle|auto/i, /travel/i], category: [/gas|fuel|transport|car/i] },
  banking: { account: [/bank.*(fee|charge)|service charge/i], category: [/fee|bank/i] },
  bank_fees: { account: [/bank.*(fee|charge)|service charge/i], category: [/fee|bank/i] },
  telecom: { account: [/telephone|phone|telecom|internet/i, /utilit/i], category: [/phone|internet|utilit/i] },
  utilities: { account: [/utilit/i], category: [/utilit/i] },
  rent_and_utilities: { account: [/utilit|rent/i], category: [/utilit|rent|housing/i] },
  lodging: { account: [/travel|lodging|hotel/i], category: [/travel/i] },
  travel: { account: [/travel/i], category: [/travel/i] },
  government: { account: [/tax|licen|government|permit/i], category: [/tax|government/i] },
  government_and_non_profit: { account: [/tax|licen|government|donation/i], category: [/tax|donation|gift/i] },
  entertainment: { account: [/meal|entertain/i], category: [/entertain/i], personal: true },
  fitness: { account: [/fitness|health/i], category: [/fitness|health|personal care/i], personal: true },
  personal_care: { account: [/personal/i], category: [/personal care|beauty/i], personal: true },
  office_supplies: { account: [/office|supplies/i], category: [/shopping/i] },
  home_improvement: { account: [/repair|maintenance/i], category: [/home|housing/i] },
  income: { account: [/^revenue$|sales|income/i], category: [/income|salary|pay/i], income: true },
  loan_payments: { account: [/loan/i], category: [/loan|debt/i] },
};

function normaliseHint(hint: string): string {
  return hint.toLowerCase().trim().replace(/[\s-]+/g, '_');
}

export function knownHint(hint: string | null | undefined): boolean {
  return !!hint && normaliseHint(hint) in HINTS;
}

export function hintIsPersonal(hint: string | null | undefined): boolean {
  return !!hint && !!HINTS[normaliseHint(hint)]?.personal;
}

export function accountForHint<T extends { id: string; name: string; type: string }>(
  hint: string | null | undefined,
  accounts: T[],
  moneyIn: boolean,
): T | null {
  if (!hint) return null;
  const map = HINTS[normaliseHint(hint)];
  if (!map) return null;
  const pool = accounts.filter((a) => (moneyIn || map.income ? a.type === 'revenue' : a.type === 'expense'));
  for (const re of map.account) {
    const hit = pool.find((a) => re.test(a.name));
    if (hit) return hit;
  }
  return null;
}

export function categoryForHint<T extends { id: string; name: string }>(
  hint: string | null | undefined,
  categories: T[],
): T | null {
  if (!hint) return null;
  const map = HINTS[normaliseHint(hint)];
  if (!map) return null;
  for (const re of map.category) {
    const hit = categories.find((c) => re.test(c.name));
    if (hit) return hit;
  }
  return null;
}
