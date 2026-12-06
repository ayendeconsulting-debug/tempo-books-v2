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
  }).format(new Date(date));
}

/**
 * Truncate a string to a given length
 */
export function truncate(str: string, length: number): string {
  return str.length > length ? `${str.slice(0, length)}...` : str;
}
