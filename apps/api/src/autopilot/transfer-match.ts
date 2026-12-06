/**
 * Phase 40.8 — transfer and card-payment detection.
 *
 * Money moving between two of the business's own accounts shows up twice:
 * once going out of one account and once coming into the other, for the same
 * amount, a day or two apart. Those two lines are one transfer, never income
 * or an expense. A credit-card payment is the same thing (bank → card).
 *
 * Pure — no I/O.
 */

export const TRANSFER_WINDOW_DAYS = 3;

export interface TransferCandidate {
  id: string;
  amount: number;
  date: Date | string;
  /** Ledger account of the bank or card the line came from. */
  accountId: string | null;
}

export interface TransferPair {
  outId: string;
  inId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  daysApart: number;
}

function toDay(d: Date | string): number {
  const s = typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10);
  return Math.round(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))) / 86_400_000);
}

const cents = (n: number) => Math.round(Math.abs(Number(n)) * 100);

/**
 * Pair equal and opposite lines between two different own accounts within
 * TRANSFER_WINDOW_DAYS. Each line is used at most once; closest dates first.
 * Lines whose account is unknown are skipped — we can't prove they are ours.
 */
export function findTransferPairs(lines: TransferCandidate[]): TransferPair[] {
  const outs = lines.filter((l) => Number(l.amount) < 0 && l.accountId);
  const ins = lines.filter((l) => Number(l.amount) > 0 && l.accountId);

  const options: TransferPair[] = [];
  for (const o of outs) {
    for (const i of ins) {
      if (o.accountId === i.accountId) continue;
      if (cents(o.amount) !== cents(i.amount)) continue;
      const daysApart = Math.abs(toDay(o.date) - toDay(i.date));
      if (daysApart > TRANSFER_WINDOW_DAYS) continue;
      options.push({
        outId: o.id,
        inId: i.id,
        fromAccountId: o.accountId as string,
        toAccountId: i.accountId as string,
        amount: cents(o.amount) / 100,
        daysApart,
      });
    }
  }

  options.sort((a, b) => a.daysApart - b.daysApart || a.outId.localeCompare(b.outId) || a.inId.localeCompare(b.inId));
  const used = new Set<string>();
  const pairs: TransferPair[] = [];
  for (const p of options) {
    if (used.has(p.outId) || used.has(p.inId)) continue;
    used.add(p.outId);
    used.add(p.inId);
    pairs.push(p);
  }
  return pairs;
}

/** Words that make a line look like a transfer or card payment. Used as a hint only. */
export const TRANSFER_HINT = /\b(transfer|tfr|xfer|payment\s*-?\s*thank\s*you|card\s*payment|credit\s*card\s*payment|bill\s*payment\s*(visa|mastercard|amex)|online\s*transfer|internet\s*transfer|from\s*savings|to\s*savings)\b/i;

/**
 * Invoice payment match: a deposit equal to an open invoice's balance.
 * When the deposit names the customer, it's a strong match; when it doesn't,
 * we only suggest it if exactly one open invoice has that balance.
 */
export interface OpenInvoice {
  id: string;
  clientName: string;
  balanceDue: number;
  issueDate: Date | string;
}

export function matchInvoice(
  deposit: { amount: number; description: string; date: Date | string },
  invoices: OpenInvoice[],
): { invoice: OpenInvoice; namedCustomer: boolean } | null {
  if (!(Number(deposit.amount) > 0)) return null;
  const amount = cents(deposit.amount);
  const day = toDay(deposit.date);
  const sameAmount = invoices.filter((inv) => cents(inv.balanceDue) === amount && toDay(inv.issueDate) <= day);
  if (sameAmount.length === 0) return null;

  const desc = deposit.description.toLowerCase();
  const named = sameAmount.filter((inv) => {
    const words = inv.clientName.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    return words.length > 0 && words.some((w) => desc.includes(w));
  });
  if (named.length === 1) return { invoice: named[0], namedCustomer: true };
  if (named.length === 0 && sameAmount.length === 1) return { invoice: sameAmount[0], namedCustomer: false };
  return null;
}
