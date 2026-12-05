import Link from 'next/link';
import { cn } from '@/lib/utils';

/** Tempo Books mark: three rising bars on the accent tile. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={cn('h-7 w-7', className)}>
      <rect width="40" height="40" rx="9" className="fill-primary" />
      <rect x="8" y="26" width="6" height="10" rx="1.5" className="fill-primary-foreground" opacity=".5" />
      <rect x="17" y="18" width="6" height="18" rx="1.5" className="fill-primary-foreground" opacity=".75" />
      <rect x="26" y="8" width="6" height="28" rx="1.5" className="fill-primary-foreground" />
    </svg>
  );
}

export function BrandLink({ className, onClick }: { className?: string; onClick?: () => void }) {
  return (
    <Link
      href="/"
      onClick={onClick}
      className={cn('inline-flex min-h-11 items-center gap-2.5 rounded-md text-foreground', className)}
    >
      <BrandMark />
      <span className="text-[17px] font-semibold tracking-[-0.01em]">Tempo Books</span>
    </Link>
  );
}
