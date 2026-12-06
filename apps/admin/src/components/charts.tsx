'use client';

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cn } from '@tempo/ui/utils';

/** Theme-aware tooltip card. */
function TipCard({ active, payload, label, format }: { active?: boolean; payload?: any[]; label?: string; format?: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-[12px] shadow-raised">
      <p className="text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-semibold tabular-nums text-foreground">{format ? format(payload[0].value) : payload[0].value}</p>
    </div>
  );
}

/** Soft area chart for a time series (sign-ups). */
export function TrendChart({
  data, height = 240, format, label = 'Value',
}: { data: { date: string; count: number }[]; height?: number; format?: (v: number) => string; label?: string }) {
  const rows = data.map((d) => ({
    ...d,
    day: new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' }).format(new Date(d.date + (d.date.length === 10 ? 'T12:00:00' : ''))),
  }));
  if (!rows.length) {
    return <div className="flex items-center justify-center text-[13px] text-muted-foreground" style={{ height }}>No data for this range.</div>;
  }
  return (
    <div style={{ height }} role="img" aria-label={`${label} over time`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <defs>
            <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.22} />
              <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="0" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={24} tickMargin={8} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
          <Tooltip content={<TipCard format={format} />} cursor={{ stroke: 'hsl(var(--border))' }} />
          <Area type="monotone" dataKey="count" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#trendFill)" dot={false} activeDot={{ r: 4 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranked horizontal bars with labels (plan mix, lead status...). */
export function BarList({
  items, format = (v) => String(v), className, plainLabels = false,
}: { items: { label: string; value: number; sub?: string; tone?: 'primary' | 'info' | 'muted' }[]; format?: (v: number) => string; className?: string; plainLabels?: boolean }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="py-6 text-center text-[13px] text-muted-foreground">Nothing yet.</p>;
  return (
    <ul className={cn('flex flex-col gap-3.5', className)}>
      {items.map((i) => (
        <li key={i.label}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
            <span className={cn('font-medium text-foreground', !plainLabels && 'capitalize')}>{i.label}</span>
            <span className="tabular-nums text-muted-foreground">
              {i.sub ? <span className="mr-2">{i.sub}</span> : null}
              <span className="font-semibold text-foreground">{format(i.value)}</span>
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className={cn('h-full rounded-full transition-[width] duration-500',
              i.tone === 'info' ? 'bg-info' : i.tone === 'muted' ? 'bg-muted-foreground/50' : 'bg-primary')}
              style={{ width: `${(i.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
