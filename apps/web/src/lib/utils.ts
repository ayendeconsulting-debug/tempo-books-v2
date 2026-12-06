/** Tailwind class merge, shared with the admin console (Phase 40.7). */
export { cn } from '@tempo/ui/utils';

/**
 * Format a number as currency (CAD by default)
 */
export function formatCurrency(
  amount: number,
  currency: string = 'CAD',
  locale: string = 'en-CA',
): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(amount);
}

/**
 * Format a date string to a readable format
 */
export function formatDate(date: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parseDay(date));
}

/**
 * "2026-01-01" is a calendar day, not an instant. new Date() would read it as
 * midnight UTC, which is the evening before in Canada, so show it as a local day.
 */
export function parseDay(date: string | Date): Date {
  if (typeof date === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  return new Date(date);
}

/**
 * Truncate a string to a given length
 */
export function truncate(str: string, length: number): string {
  return str.length > length ? `${str.slice(0, length)}...` : str;
}
