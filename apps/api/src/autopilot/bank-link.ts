/**
 * Phase 40.8 — link each bank account to its ledger account once.
 *
 * Before 40.8 the ledger account was guessed on every post from the Plaid
 * account id stored in source_account_name, which never matched an account
 * name, so everything fell back to the first bank account. Now each Plaid
 * account carries ledger_account_id, chosen once (automatically at connect,
 * changeable in Bank accounts).
 *
 * Pure chooser — the service does the I/O.
 */

export interface LedgerAccountLite {
  id: string;
  code: string;
  name: string;
  type: string;
  subtype: string | null;
  is_active: boolean;
}

export interface PlaidAccountLite {
  name: string;
  official_name?: string | null;
  type: string | null;
  subtype: string | null;
  mask: string | null;
}

export type LinkPlan =
  | { link: string }
  | { create: { code: string; name: string; type: 'asset' | 'liability'; subtype: 'bank' | 'credit_card' } };

export function isCard(p: PlaidAccountLite): boolean {
  return p.type === 'credit' || (p.subtype ?? '').toLowerCase().includes('credit');
}

function hint(p: PlaidAccountLite): RegExp | null {
  const s = `${p.subtype ?? ''} ${p.name} ${p.official_name ?? ''}`.toLowerCase();
  if (/sav/.test(s)) return /sav/i;
  if (/cheq|check|chq/.test(s)) return /cheq|check|chq|cash/i;
  return null;
}

/** Next free 4-digit code after `base`, within base+1..base+99. */
export function nextFreeCode(base: number, used: Set<string>): string {
  for (let c = base + 1; c < base + 100; c++) {
    if (!used.has(String(c))) return String(c);
  }
  return String(base + 100 + Math.floor(Math.random() * 800));
}

/**
 * Choose the ledger account for a Plaid account.
 * - Reuse an unlinked account of the right kind when the name hints match,
 *   or when it is the only unlinked one of that kind (e.g. "Cash and Bank").
 * - Otherwise create "<name> ••1234" with the next free code.
 */
export function chooseLedgerLink(
  plaid: PlaidAccountLite,
  accounts: LedgerAccountLite[],
  linkedIds: Set<string>,
): LinkPlan {
  const card = isCard(plaid);
  const subtype = card ? 'credit_card' : 'bank';
  const free = accounts.filter((a) => a.is_active && a.subtype === subtype && !linkedIds.has(a.id));

  const h = hint(plaid);
  if (h) {
    const hinted = free.filter((a) => h.test(a.name));
    if (hinted.length >= 1) return { link: hinted.sort((a, b) => a.code.localeCompare(b.code))[0].id };
  }
  const sameKindLinked = accounts.some((a) => a.subtype === subtype && linkedIds.has(a.id));
  if (free.length === 1 && !sameKindLinked) return { link: free[0].id };

  const used = new Set(accounts.map((a) => a.code));
  const base = card ? 2100 : 1000;
  const label = (plaid.name || (card ? 'Credit card' : 'Bank account')).slice(0, 200);
  return {
    create: {
      code: nextFreeCode(base, used),
      name: plaid.mask ? `${label} ••${plaid.mask}` : label,
      type: card ? 'liability' : 'asset',
      subtype,
    },
  };
}
