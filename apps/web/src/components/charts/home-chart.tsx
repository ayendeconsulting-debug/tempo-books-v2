'use client';

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTheme } from '@/components/theme-provider';
import { formatCurrency } from '@/lib/utils';

export interface HomeMonth {
  month: string;
  label: string;
  money_in: number;
  money_out: number;
}

/** Phase 40.5c — the one chart on Home: money in and out for the last 6 months. */
export function HomeChart({ months, inLabel, outLabel }: { months: HomeMonth[]; inLabel: string; outLabel: string }) {
  const { theme } = useTheme();
  const axis = 'hsl(var(--muted-foreground))';
  const grid = 'hsl(var(--border))';
  const data = months.map((m) => ({ label: m.label, [inLabel]: m.money_in, [outLabel]: m.money_out }));
  const summary = months
    .map((m) => `${m.label}: in ${formatCurrency(m.money_in)}, out ${formatCurrency(m.money_out)}`)
    .join('; ');

  return (
    <div className="h-[220px] w-full" role="img" aria-label={`Money in and out by month. ${summary}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={grid} vertical={false} />
          <XAxis dataKey="label" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis
            tick={{ fill: axis, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={48}
            tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `$${Number((v / 1000).toFixed(1))}k` : `$${v}`)}
          />
          <Tooltip
            formatter={(value, name) => [formatCurrency(Number(value)), String(name)]}
            contentStyle={{
              backgroundColor: 'hsl(var(--card))',
              border: `1px solid ${grid}`,
              borderRadius: 8,
              fontSize: 12,
              color: 'hsl(var(--foreground))',
            }}
            cursor={{ fill: theme === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)' }}
          />
          <Legend wrapperStyle={{ fontSize: 12, color: axis }} />
          <Bar dataKey={inLabel} fill="var(--de-accent-teal)" radius={[3, 3, 0, 0]} maxBarSize={22} />
          <Bar dataKey={outLabel} fill="var(--de-accent-coral)" radius={[3, 3, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
