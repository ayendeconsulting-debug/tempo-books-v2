import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge Tailwind classes (shared by every @tempo/ui component). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
