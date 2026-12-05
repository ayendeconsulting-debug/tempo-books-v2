import { cn } from '@/lib/utils';

const TXNS = [
  { name: 'Adobe Creative Cloud', cat: 'Software, HST claimable', amt: '−$29.99', tag: 'Business' },
  { name: 'Loblaws', cat: 'Groceries', amt: '−$112.48', tag: 'Personal' },
  { name: 'Client payment: Northgate', cat: 'Sales', amt: '+$2,400.00', tag: 'Business' },
];

const KPIS = [
  { label: 'Income', value: '$8,420' },
  { label: 'Expenses', value: '$2,915' },
  { label: 'Tax set aside', value: '$1,650' },
];

/** Product preview for the hero, built in code (no images). Sample data. */
export function ProductPreview({ className }: { className?: string }) {
  return (
    <figure
      className={cn('min-w-0 rounded-2xl bg-card p-4 shadow-raised sm:p-6', className)}
      aria-label="Example of the Tempo Books home screen with sample data"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="text-[13px] text-muted-foreground">December so far</p>
          <p className="mt-1 text-[24px] font-semibold tracking-[-0.02em] tabular-nums text-foreground sm:text-[28px]">$5,505 profit</p>
        </div>
        <span className="rounded-full bg-warning-light px-2.5 py-1 text-xs font-medium text-warning">HST owing $716, due Jan 31</span>
      </div>

      <div className="my-5 grid grid-cols-3 gap-2 sm:gap-3">
        {KPIS.map((k) => (
          <div key={k.label} className="min-w-0 rounded-[10px] bg-background p-2.5 sm:p-3">
            <p className="truncate text-xs text-muted-foreground">{k.label}</p>
            <p className="mt-1 text-[15px] font-semibold tabular-nums text-foreground sm:text-[17px]">{k.value}</p>
          </div>
        ))}
      </div>

      <div className="mb-1 flex items-center justify-between">
        <p className="text-sm font-semibold text-foreground">Sorted for you, ready to confirm</p>
        <span className="text-xs text-muted-foreground">3 of 12</span>
      </div>
      <ul>
        {TXNS.map((t) => (
          <li key={t.name} className="flex items-center gap-3 border-t border-border py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{t.name}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{t.cat}</p>
            </div>
            <span
              className={cn(
                'hidden rounded-full px-2 py-0.5 text-[11px] font-medium min-[380px]:inline',
                t.tag === 'Business' ? 'bg-primary-light text-primary-hover' : 'bg-muted text-text-secondary',
              )}
            >
              {t.tag}
            </span>
            <span className="w-[84px] text-right text-sm font-medium tabular-nums text-foreground">{t.amt}</span>
          </li>
        ))}
      </ul>
      <figcaption className="mt-3 text-xs text-muted-foreground">Sample data</figcaption>
    </figure>
  );
}
