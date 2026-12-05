import * as React from 'react';
import { cn } from '@/lib/utils';

type Tone = 'neutral' | 'positive' | 'negative' | 'warning';

const toneClass: Record<Tone, string> = {
  neutral: 'text-muted-foreground',
  positive: 'text-success',
  negative: 'text-danger',
  warning: 'text-warning',
};

export interface KpiTileProps extends React.HTMLAttributes<HTMLDivElement> {
  label: string;
  value: React.ReactNode;
  /** Small line under the value, e.g. "+12% vs Nov" or "Due Jan 31". */
  note?: React.ReactNode;
  noteTone?: Tone;
  icon?: React.ReactNode;
}

/** Headline figure tile (Calm ledger): label, big tabular value, one note line. */
export function KpiTile({ label, value, note, noteTone = 'neutral', icon, className, ...props }: KpiTileProps) {
  return (
    <div
      className={cn('rounded-lg border border-border bg-card p-4 shadow-card sm:p-5', className)}
      {...props}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-caption text-muted-foreground">{label}</p>
        {icon ? <span className="text-muted-foreground [&_svg]:h-4 [&_svg]:w-4" aria-hidden="true">{icon}</span> : null}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">{value}</p>
      {note ? <p className={cn('mt-1 text-xs', toneClass[noteTone])}>{note}</p> : null}
    </div>
  );
}
