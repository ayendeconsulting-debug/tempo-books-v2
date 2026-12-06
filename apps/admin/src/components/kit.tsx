'use client';

import * as React from 'react';
import { Check, ChevronLeft, ChevronRight, CircleAlert, Copy, RefreshCw, Search, X } from 'lucide-react';
import { cn } from '@tempo/ui/utils';
import { Button } from '@tempo/ui/button';

/* ──────────────────────────────────────────────────────────────────────────
   Phase 40.7 admin console kit. Built on @tempo/ui and the Calm ledger
   tokens: quiet surfaces, generous spacing, one accent colour.
   ────────────────────────────────────────────────────────────────────────── */

/** Page wrapper: consistent width and rhythm for every screen. */
export function Page({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10 animate-rise', className)}>{children}</div>;
}

export function PageTitle({
  title, description, eyebrow, actions,
}: { title: React.ReactNode; description?: React.ReactNode; eyebrow?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:mb-8 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow ? <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-primary">{eyebrow}</p> : null}
        <h1 className="mt-1 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-foreground sm:text-[28px]">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** A card-like section with an optional header row. */
export function Panel({
  title, description, actions, children, className, bodyClassName, flush = false,
}: {
  title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode;
  children: React.ReactNode; className?: string; bodyClassName?: string; flush?: boolean;
}) {
  return (
    <section className={cn('overflow-hidden rounded-xl border border-border bg-card shadow-card', className)}>
      {title || actions ? (
        <div className="flex flex-col gap-2 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            {title ? <h2 className="text-[15px] font-semibold text-foreground">{title}</h2> : null}
            {description ? <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn(flush ? '' : 'p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

type Tone = 'neutral' | 'good' | 'bad' | 'warn' | 'info';
const toneText: Record<Tone, string> = {
  neutral: 'text-muted-foreground', good: 'text-success', bad: 'text-danger', warn: 'text-warning', info: 'text-info',
};

/** Headline number. */
export function Stat({
  label, value, note, tone = 'neutral', icon, loading, href,
}: { label: string; value: React.ReactNode; note?: React.ReactNode; tone?: Tone; icon?: React.ReactNode; loading?: boolean; href?: string }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12px] font-medium leading-snug text-muted-foreground sm:text-[13px]">{label}</p>
        {icon ? <span className="hidden h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary sm:flex [&_svg]:h-4 [&_svg]:w-4" aria-hidden="true">{icon}</span> : null}
      </div>
      {loading ? (
        <div className="skeleton mt-3 h-8 w-24" />
      ) : (
        <p className="mt-2 text-[22px] font-semibold leading-none tracking-[-0.025em] tabular-nums text-foreground sm:mt-3 sm:text-[28px]">{value}</p>
      )}
      {note ? <p className={cn('mt-2 line-clamp-2 text-[12px] leading-snug', toneText[tone])}>{note}</p> : <div className="mt-2 h-[18px]" />}
    </>
  );
  const cls = 'block rounded-xl border border-border bg-card p-4 shadow-card transition-[border-color,box-shadow] sm:p-5';
  return href ? <a href={href} className={cn(cls, 'hover:border-primary/40 hover:shadow-raised')}>{body}</a> : <div className={cls}>{body}</div>;
}

export function StatGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4', className)}>{children}</div>;
}

/* ── Pills ─────────────────────────────────────────────────────────────── */

const pillTone: Record<Tone, string> = {
  neutral: 'bg-muted text-muted-foreground',
  good: 'bg-success-light text-success',
  bad: 'bg-danger-light text-danger',
  warn: 'bg-warning-light text-warning',
  info: 'bg-info-light text-info',
};

export function Pill({ tone = 'neutral', children, dot = false, className }: { tone?: Tone; children: React.ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium', pillTone[tone], className)}>
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

const STATUS_TONE: Record<string, Tone> = {
  active: 'good', past_due: 'warn', read_only: 'bad', cancelled: 'neutral', incomplete: 'neutral',
  sent: 'good', sending: 'warn', scheduled: 'info', draft: 'neutral', failed: 'bad', pending: 'info',
  accrued: 'warn', paid: 'good', voided: 'bad', revoked: 'neutral', removed: 'neutral', expired: 'neutral',
  new: 'info', contacted: 'warn', nurturing: 'info', converted: 'good', lost: 'neutral',
};
const STATUS_LABEL: Record<string, string> = {
  past_due: 'Past due', read_only: 'Read only', incomplete: 'Not paid yet',
};

export function StatusPill({ status, comp }: { status: string | null | undefined; comp?: boolean }) {
  if (comp) return <Pill tone="info" dot>Comp</Pill>;
  if (!status) return <Pill>No plan</Pill>;
  const label = STATUS_LABEL[status] ?? status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, ' ');
  return <Pill tone={STATUS_TONE[status] ?? 'neutral'} dot>{label}</Pill>;
}

export function PlanPill({ plan }: { plan: string | null | undefined }) {
  if (!plan) return <span className="text-muted-foreground">—</span>;
  const cls = plan === 'business' ? 'border-primary/30 text-primary' : plan === 'pro' ? 'border-info/30 text-info' : 'border-border text-muted-foreground';
  return <span className={cn('inline-flex rounded-md border px-1.5 py-0.5 text-[12px] font-semibold capitalize', cls)}>{plan}</span>;
}

/* ── Inputs and toolbars ───────────────────────────────────────────────── */

export function SearchInput({
  value, onChange, placeholder = 'Search', className, autoFocus,
}: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; autoFocus?: boolean }) {
  return (
    <div className={cn('relative w-full sm:w-72', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus}
        aria-label={placeholder}
        className="h-10 w-full rounded-lg border border-input bg-card pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
      />
      {value ? (
        <button type="button" onClick={() => onChange('')} aria-label="Clear search"
          className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground">
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}

/** Debounced value (search boxes). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Pill-shaped segmented filter. */
export function Segmented<T extends string>({
  value, onChange, options, label,
}: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-border bg-muted/60 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={cn('flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors',
              on ? 'bg-card text-foreground shadow-card' : 'text-muted-foreground hover:text-foreground')}>
            {o.label}
            {o.count !== undefined ? <span className={cn('tabular-nums text-[11px]', on ? 'text-primary' : 'text-muted-foreground')}>{o.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function SelectField({
  value, onChange, options, label, className,
}: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string; className?: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
      className={cn('h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20', className)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Field({ label, hint, children, required }: { label: string; hint?: React.ReactNode; children: React.ReactNode; required?: boolean }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-foreground">{label}{required ? <span className="text-danger"> *</span> : null}</span>
      {children}
      {hint ? <span className="text-[12px] text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export const inputCls =
  'h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60';
export const textareaCls =
  'w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';

/* ── Data table ────────────────────────────────────────────────────────── */

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  align?: 'left' | 'right' | 'center';
  className?: string;
  /** Hide below this breakpoint. */
  hideBelow?: 'sm' | 'md' | 'lg' | 'xl';
  width?: string;
}

const hideCls = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' };

export function DataTable<T>({
  columns, rows, rowKey, loading, error, onRetry, empty, onRowClick, minWidth = 0, expanded,
}: {
  columns: Column<T>[];
  rows: T[] | null | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty?: React.ReactNode;
  onRowClick?: (row: T) => void;
  minWidth?: number;
  /** Extra content under a row (expanded details). */
  expanded?: (row: T) => React.ReactNode | null;
}) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  const showSkeleton = loading && !rows?.length;
  return (
    <div className="relative w-full overflow-x-auto [-webkit-overflow-scrolling:touch]">
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-border">
            {columns.map((c) => (
              <th key={c.key} scope="col" style={c.width ? { width: c.width } : undefined}
                className={cn('h-10 whitespace-nowrap bg-card px-4 text-[12px] font-medium uppercase tracking-[0.06em] text-muted-foreground first:pl-5 last:pr-5',
                  c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left',
                  c.hideBelow && hideCls[c.hideBelow])}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cn(loading && rows?.length ? 'opacity-60 transition-opacity' : '')}>
          {showSkeleton
            ? Array.from({ length: 6 }).map((_, i) => (
                <tr key={i} className="border-b border-border last:border-0">
                  {columns.map((c) => (
                    <td key={c.key} className={cn('h-14 px-4 first:pl-5 last:pr-5', c.hideBelow && hideCls[c.hideBelow])}>
                      <div className="skeleton h-3.5" style={{ width: `${45 + ((i * 17 + c.key.length * 7) % 45)}%` }} />
                    </td>
                  ))}
                </tr>
              ))
            : rows?.map((r) => {
                const extra = expanded?.(r);
                return (
                  <React.Fragment key={rowKey(r)}>
                    <tr
                      onClick={onRowClick ? () => onRowClick(r) : undefined}
                      onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter') onRowClick(r); } : undefined}
                      tabIndex={onRowClick ? 0 : undefined}
                      className={cn('border-b border-border transition-colors last:border-0',
                        onRowClick && 'cursor-pointer hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none',
                        extra && 'border-b-0 bg-accent/30')}>
                      {columns.map((c) => (
                        <td key={c.key}
                          className={cn('h-14 px-4 align-middle first:pl-5 last:pr-5',
                            c.align === 'right' ? 'text-right tabular-nums' : c.align === 'center' ? 'text-center' : '',
                            c.hideBelow && hideCls[c.hideBelow], c.className)}>
                          {c.cell(r)}
                        </td>
                      ))}
                    </tr>
                    {extra ? (
                      <tr className="border-b border-border bg-accent/30">
                        <td colSpan={columns.length} className="px-5 pb-5 pt-1">{extra}</td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              })}
        </tbody>
      </table>
      {!showSkeleton && rows && rows.length === 0 ? <div className="px-5 py-14">{empty ?? <Empty title="Nothing here yet" />}</div> : null}
    </div>
  );
}

export function Pagination({
  page, pageSize, total, onPage,
}: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-[13px] text-muted-foreground">
      <span className="tabular-nums">{from}–{to} of {total.toLocaleString('en-CA')}</span>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
        <span className="px-2 tabular-nums">{page} / {pages}</span>
        <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}

/* ── States ────────────────────────────────────────────────────────────── */

export function Empty({ icon, title, description, action }: { icon?: React.ReactNode; title: string; description?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center">
      {icon ? <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary-light text-primary [&_svg]:h-5 [&_svg]:w-5">{icon}</div> : null}
      <p className="text-[15px] font-semibold text-foreground">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-danger-light text-danger"><CircleAlert className="h-5 w-5" /></div>
      <p className="text-[15px] font-semibold text-foreground">Could not load this</p>
      <p className="max-w-md text-[13px] text-muted-foreground">{message}</p>
      {onRetry ? <Button variant="outline" size="sm" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" />Try again</Button> : null}
    </div>
  );
}

export function RefreshButton({ onClick, loading }: { onClick: () => void; loading?: boolean }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick} disabled={loading} aria-label="Refresh">
      <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
      <span className="hidden sm:inline">Refresh</span>
    </Button>
  );
}

/* ── Small pieces ──────────────────────────────────────────────────────── */

export function CopyText({ value, label, mono = true, className }: { value: string; label?: string; mono?: boolean; className?: string }) {
  const [done, setDone] = React.useState(false);
  return (
    <button type="button"
      onClick={(e) => { e.stopPropagation(); void navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1600); }}
      className={cn('group inline-flex max-w-full items-center gap-1.5 rounded-md text-left text-[12px] text-muted-foreground hover:text-foreground', mono && 'font-mono', className)}
      aria-label={`Copy ${label ?? value}`}>
      <span className="truncate">{label ?? value}</span>
      {done ? <Check className="h-3.5 w-3.5 flex-shrink-0 text-success" /> : <Copy className="h-3.5 w-3.5 flex-shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />}
    </button>
  );
}

/** Definition list for read-only detail views. */
export function KeyValues({ items, columns = 2 }: { items: { label: string; value: React.ReactNode }[]; columns?: 1 | 2 | 3 }) {
  return (
    <dl className={cn('grid gap-x-8 gap-y-5', columns === 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : columns === 2 ? 'sm:grid-cols-2' : '')}>
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted-foreground">{i.label}</dt>
          <dd className="mt-1 break-words text-sm text-foreground">{i.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Avatar({ name, src, size = 32 }: { name: string; src?: string | null; size?: number }) {
  const ini = (name.trim().split(/\s+/).map((p) => p[0]).join('').slice(0, 2) || '?').toUpperCase();
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} className="flex-shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex flex-shrink-0 items-center justify-center rounded-full bg-primary-light text-[11px] font-semibold text-primary" style={{ width: size, height: size }}>{ini}</span>
  );
}

/** Two-line cell: strong name, quiet secondary line. */
export function NameCell({ title, sub, leading }: { title: React.ReactNode; sub?: React.ReactNode; leading?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {leading}
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{title}</p>
        {sub ? <p className="truncate text-[12px] text-muted-foreground">{sub}</p> : null}
      </div>
    </div>
  );
}

/** Horizontal meter (rates against a target). */
export function Meter({ value, target, invert = false }: { value: number | null; target: number; invert?: boolean }) {
  const v = value ?? 0;
  const good = value === null ? null : invert ? v < target : v >= target;
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-1.5 w-24 overflow-hidden rounded-full bg-muted">
        <div className={cn('absolute inset-y-0 left-0 rounded-full', good === null ? 'bg-muted-foreground/40' : good ? 'bg-success' : 'bg-danger')}
          style={{ width: `${Math.min(100, Math.max(0, v))}%` }} />
      </div>
      <span className={cn('w-12 text-right tabular-nums text-[13px]', good === false && 'text-danger')}>{value === null ? '—' : `${v}%`}</span>
    </div>
  );
}
