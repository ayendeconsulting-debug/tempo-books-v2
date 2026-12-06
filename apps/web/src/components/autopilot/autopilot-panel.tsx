'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Check, ChevronDown, ChevronUp, Loader2, Pencil, Rocket, Undo2 } from 'lucide-react';
import { Button } from '@tempo/ui/button';
import { toastError, toastSuccess } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { useIsAdmin } from '@/hooks/use-role';
import {
  MODE_LABEL, money, type AutopilotReview, type Choice, type ConfirmResult, type ReviewGroup,
} from '@/lib/autopilot-types';
import {
  alwaysDoThis, applyToSimilar, confirmMany, confirmTransaction, undoAutopilot,
} from '@/app/(app)/transactions/autopilot-actions';
import { ChoicePicker, valueToChoice, choiceToValue, type PickerAccount, type PickerCategory } from './choice-picker';

type Tab = 'ready' | 'needs' | 'posted';

interface Props {
  review: AutopilotReview;
  ledger: boolean;
  accounts: PickerAccount[];
  categories: PickerCategory[];
  /** Phase 40.10: sample data mode. Everything is read only; nothing can be posted. */
  sample?: boolean;
}

function ScoreBadge({ score }: { score: number }) {
  const tone = score >= 90 ? 'bg-success-light text-success' : score >= 75 ? 'bg-accent-teal-muted text-accent-teal' : 'bg-muted text-muted-foreground';
  return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums', tone)} title="How sure Autopilot is (0–100)">{score}</span>;
}

/** After a confirm: offer "Always do this?" or say a rule was made. */
function afterConfirm(res: ConfirmResult) {
  if (res.rule_created) {
    toastSuccess(`New rule: ${res.rule_created.name}`, 'You chose the same thing 3 times, so future ones post automatically.');
    return;
  }
  if (res.ask_always) {
    const { merchant_key, merchant, choice } = res.ask_always;
    toast(`Always do this for ${merchant}?`, {
      description: 'Autopilot will post future ones the same way.',
      duration: 8000,
      action: {
        label: 'Always',
        onClick: async () => {
          const r = await alwaysDoThis(merchant_key, merchant, choice);
          if (r.success) toastSuccess(`Rule saved for ${merchant}`);
          else toastError('Could not save the rule', r.error);
        },
      },
    });
  }
}

function GroupRow({
  g, editable, ledger, accounts, categories, busy, onConfirm, onChange,
}: {
  g: ReviewGroup;
  editable: boolean;
  ledger: boolean;
  accounts: PickerAccount[];
  categories: PickerCategory[];
  busy: boolean;
  onConfirm?: () => void;
  onChange: (choice: Choice) => void;
}) {
  const [editing, setEditing] = useState(!g.choice || g.score < 60);
  const [value, setValue] = useState(choiceToValue(g.choice));
  const moneyIn = g.latest.amount > 0;
  const choice = valueToChoice(value);

  return (
    <li className="flex flex-col gap-2 border-b border-border px-4 py-3 last:border-b-0">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
            <span className="truncate">{g.merchant}</span>
            {g.count > 1 && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{g.count}×</span>}
          </p>
          <p className="truncate text-xs text-muted-foreground">{g.latest.date} · {g.latest.description}</p>
        </div>
        <span className={cn('shrink-0 text-sm font-semibold tabular-nums', g.total > 0 ? 'text-success' : 'text-foreground')}>{money(g.total)}</span>
      </div>

      {!editing && g.choice && (
        <div className="flex flex-wrap items-center gap-2">
          <ScoreBadge score={g.score} />
          <span className="text-sm text-foreground">{g.choice_label}</span>
          {g.reason && <span className="text-xs text-muted-foreground">· {g.reason}</span>}
        </div>
      )}
      {!editing && g.held.length > 0 && (
        <p className="text-xs text-muted-foreground">Waiting for you: {g.held[0]}{g.held.length > 1 ? ` (+${g.held.length - 1} more)` : ''}</p>
      )}

      {editable && (editing ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <ChoicePicker value={value} onChange={setValue} ledger={ledger} accounts={accounts} categories={categories} moneyIn={moneyIn} />
          <div className="flex gap-2">
            <Button size="sm" disabled={!choice || busy} onClick={() => choice && onChange(choice)} className="min-h-10 flex-1 sm:flex-none">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              <span className="ml-1">{g.count > 1 ? `Save all ${g.count}` : 'Save'}</span>
            </Button>
            {g.choice && g.score >= 60 && (
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)} className="min-h-10">Cancel</Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" onClick={onConfirm} disabled={busy} className="min-h-10 flex-1 sm:flex-none">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            <span className="ml-1">{g.count > 1 ? `Confirm all ${g.count}` : 'Confirm'}</span>
          </Button>
          <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={busy} className="min-h-10">
            <Pencil className="h-4 w-4" /><span className="ml-1">Change</span>
          </Button>
        </div>
      ))}
    </li>
  );
}

/**
 * Phase 40.8 — the exceptions-only review.
 * Autopilot posts what it's sure of; this shows what it isn't, grouped by
 * merchant, plus what it posted recently (with Undo).
 */
export function AutopilotPanel({ review, ledger, accounts, categories, sample = false }: Props) {
  const router = useRouter();
  const isAdmin = useIsAdmin() && !sample;
  const [pending, start] = useTransition();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const initialTab: Tab = review.suggestions.length ? 'ready' : review.unknown.length ? 'needs' : 'posted';
  const [tab, setTab] = useState<Tab>(initialTab);
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const ready = review.suggestions.filter((g) => !hidden.has(g.ids[0]));
  const needs = review.unknown.filter((g) => !hidden.has(g.ids[0]));
  const posted = review.auto_posted.filter((p) => !hidden.has(p.id));
  const { settings } = review;

  function done(key: string) {
    setHidden((h) => new Set(h).add(key));
    setBusyKey(null);
    router.refresh();
  }

  function confirmGroup(g: ReviewGroup) {
    setBusyKey(g.ids[0]);
    start(async () => {
      if (g.ids.length === 1) {
        const r = await confirmTransaction(g.ids[0]);
        if (!r.success) { setBusyKey(null); toastError('Could not confirm', r.error); return; }
        afterConfirm(r.data);
      } else {
        const r = await confirmMany(g.ids);
        if (!r.success) { setBusyKey(null); toastError('Could not confirm', r.error); return; }
        if (r.data.failed) toastError(`${r.data.failed} could not be posted`, r.data.errors[0]);
        else toastSuccess(`${r.data.done} confirmed`);
      }
      done(g.ids[0]);
    });
  }

  function saveGroup(g: ReviewGroup, choice: Choice) {
    setBusyKey(g.ids[0]);
    start(async () => {
      const first = await confirmTransaction(g.ids[0], choice);
      if (!first.success) { setBusyKey(null); toastError('Could not save', first.error); return; }
      const rest = g.ids.slice(1);
      if (rest.length) {
        const r = await applyToSimilar(g.ids[0], choice, rest);
        if (r.success && r.data.failed) toastError(`${r.data.failed} could not be posted`, r.data.errors[0]);
      }
      const more = first.data.similar_count - rest.length;
      if (more > 0) {
        toast(`Apply to ${more} similar from ${g.merchant}?`, {
          duration: 8000,
          action: {
            label: `Apply to ${more}`,
            onClick: async () => {
              const r = await applyToSimilar(g.ids[0], choice);
              if (r.success) { toastSuccess(`${r.data.done} updated`); router.refresh(); }
              else toastError('Could not apply', r.error);
            },
          },
        });
      } else {
        afterConfirm(first.data);
      }
      done(g.ids[0]);
    });
  }

  function undo(id: string) {
    setBusyKey(id);
    start(async () => {
      const r = await undoAutopilot(id);
      if (!r.success) { setBusyKey(null); toastError('Could not undo', r.error); return; }
      toastSuccess('Undone', 'A reversing entry was posted and the line is back in review. Autopilot will learn from this.');
      done(id);
    });
  }

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'ready', label: 'Ready to confirm', count: ready.reduce((s, g) => s + g.count, 0) },
    { key: 'needs', label: 'Needs you', count: needs.reduce((s, g) => s + g.count, 0) },
    { key: 'posted', label: 'Posted by Autopilot', count: posted.length },
  ];

  if (settings.mode === 'off' && !ready.length && !posted.length) return null;
  const nothing = !ready.length && !needs.length && !posted.length;

  return (
    <section id="review" className="scroll-mt-4 border-b border-border bg-background" aria-label="Autopilot">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex min-h-10 items-center gap-2 text-left">
          <Rocket className="h-4 w-4 text-accent-teal" aria-hidden="true" />
          <span className="text-sm font-semibold text-foreground">Autopilot</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{MODE_LABEL[settings.mode]}</span>
          {sample && <span className="rounded-full bg-warning-light px-2 py-0.5 text-[11px] font-medium text-warning">Sample</span>}
          {open ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
        </button>
        <Link href="/settings#autopilot" className="text-xs font-medium text-accent-teal underline-offset-2 hover:underline">Autopilot settings</Link>
      </div>

      {open && (
        <div className="px-4 pb-4 sm:px-6">
          {settings.paused_reason && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-warning/20 bg-warning-light px-3 py-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <p className="text-xs text-warning">{settings.paused_reason}</p>
            </div>
          )}

          {nothing ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
              Nothing waiting. Autopilot will sort new transactions as they arrive, and anything it isn&apos;t sure about shows up here for a quick yes.
            </p>
          ) : (
            <>
              <div className="mb-2 flex gap-1 overflow-x-auto" role="tablist">
                {tabs.map((t) => (
                  <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
                    className={cn('inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm',
                      tab === t.key ? 'bg-accent-teal-muted font-medium text-accent-teal' : 'text-muted-foreground hover:bg-muted')}>
                    {t.label}
                    <span className="rounded-full bg-background px-1.5 text-[11px] tabular-nums">{t.count}</span>
                  </button>
                ))}
              </div>

              <div className="max-h-[28rem] overflow-y-auto rounded-lg border border-border">
                {tab === 'ready' && (ready.length ? (
                  <ul>
                    {ready.map((g) => (
                      <GroupRow key={g.ids[0]} g={g} editable={isAdmin} ledger={ledger} accounts={accounts} categories={categories}
                        busy={pending && busyKey === g.ids[0]} onConfirm={() => confirmGroup(g)} onChange={(c) => saveGroup(g, c)} />
                    ))}
                  </ul>
                ) : <p className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing to confirm.</p>)}

                {tab === 'needs' && (needs.length ? (
                  <ul>
                    {needs.map((g) => (
                      <GroupRow key={g.ids[0]} g={g} editable={isAdmin} ledger={ledger} accounts={accounts} categories={categories}
                        busy={pending && busyKey === g.ids[0]} onChange={(c) => saveGroup(g, c)} />
                    ))}
                  </ul>
                ) : <p className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing needs you right now.</p>)}

                {tab === 'posted' && (posted.length ? (
                  <ul>
                    {posted.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-b-0">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">{p.merchant}</p>
                          <p className="truncate text-xs text-muted-foreground">{p.date} · {p.choice_label ?? p.description}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-sm font-semibold tabular-nums">{money(p.amount)}</span>
                          {isAdmin && p.can_undo && (
                            <Button size="sm" variant="outline" disabled={pending && busyKey === p.id} onClick={() => undo(p.id)} className="min-h-10">
                              {pending && busyKey === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
                              <span className="ml-1 hidden sm:inline">Undo</span>
                            </Button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : <p className="px-4 py-6 text-center text-sm text-muted-foreground">Autopilot hasn’t posted anything in the last 14 days.</p>)}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
