'use client';

import { Check, Circle } from 'lucide-react';
import type { SetupProgress } from '@tempo/core';
import { date } from '@/lib/format';
import { Panel, Pill } from '@/components/kit';

/** Phase 40.10 — a business's getting started checklist (read only, real data only). */
export function SetupPanel({ setup }: { setup: SetupProgress | null }) {
  if (!setup) {
    return <Panel title="Getting started"><p className="text-sm text-muted-foreground">No checklist: this business has no live plan.</p></Panel>;
  }
  const status = setup.finished ? <Pill tone="good">Finished</Pill>
    : setup.complete ? <Pill tone="good">All set</Pill>
    : setup.hidden ? <Pill tone="warn">Hidden by owner</Pill>
    : <Pill tone="info">In progress</Pill>;
  return (
    <Panel title="Getting started" description={`${setup.done} of ${setup.total} required steps done`} actions={status} flush>
      <ul className="divide-y divide-border">
        {setup.steps.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-5 py-3">
            {s.done
              ? <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-3 w-3" aria-hidden="true" /></span>
              : <Circle className="h-5 w-5 text-muted-foreground/50" aria-hidden="true" />}
            <span className={s.done ? 'flex-1 text-sm text-foreground' : 'flex-1 text-sm text-muted-foreground'}>
              {s.title}{s.optional ? <span className="ml-2 text-[12px] text-muted-foreground">(optional)</span> : null}
            </span>
            <span className="text-[12px] tabular-nums text-muted-foreground">{s.done_at ? date(s.done_at) : s.id === setup.next ? 'Next up' : ''}</span>
          </li>
        ))}
      </ul>
      {setup.sample.active ? <p className="border-t border-border px-5 py-3 text-[12px] text-warning">Sample data is switched on (nothing sample is stored or counted).</p> : null}
    </Panel>
  );
}
