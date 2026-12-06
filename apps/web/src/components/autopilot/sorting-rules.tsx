'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Filter, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@tempo/ui/button';
import { Input } from '@tempo/ui/input';
import { Label } from '@tempo/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@tempo/ui/card';
import { toastError, toastSuccess } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { useIsAdmin } from '@/hooks/use-role';
import type { AutopilotRule, RuleActions, RuleConditions } from '@/lib/autopilot-types';
import { createRule, deleteRule, updateRule } from '@/app/(app)/transactions/autopilot-actions';
import { ChoicePicker, valueToChoice, type PickerAccount, type PickerCategory } from './choice-picker';

const SOURCE_LABEL: Record<AutopilotRule['source'], string> = {
  manual: 'Yours',
  auto: 'Made by Autopilot',
  migrated: 'Carried over',
};

const selectCls = 'w-full min-h-10 text-sm border border-border rounded-lg px-3 py-2 outline-none focus:border-accent-teal bg-background text-foreground';

interface Props {
  rules: AutopilotRule[];
  ledger: boolean;
  accounts: PickerAccount[];
  categories: PickerCategory[];
  taxCodes: { id: string; code: string; name: string }[];
  canSplit: boolean;
}

function emptyForm() {
  return { name: '', merchant: '', keyword: '', amountMin: '', amountMax: '', direction: '', account: '', dayMin: '', dayMax: '', then: '', tax: '', pct: '' };
}

/**
 * Phase 40.8 — Sorting rules: one rules engine for everything
 * (replaces Classification rules and Personal rules).
 */
export function SortingRules({ rules, ledger, accounts, categories, taxCodes, canSplit }: Props) {
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const [pending, start] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [f, setF] = useState(emptyForm());
  const [error, setError] = useState<string | null>(null);
  const own = accounts.filter((a) => a.account_subtype === 'bank' || a.account_subtype === 'credit_card');
  const set = (k: keyof ReturnType<typeof emptyForm>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  function save() {
    setError(null);
    const num = (v: string) => (v.trim() === '' ? null : Number(v));
    const conditions: RuleConditions = {
      merchant: f.merchant.trim() || null,
      keyword: f.keyword.trim() || null,
      amount_min: num(f.amountMin),
      amount_max: num(f.amountMax),
      direction: (f.direction || null) as RuleConditions['direction'],
      account_id: f.account || null,
      day_min: num(f.dayMin),
      day_max: num(f.dayMax),
    };
    const choice = valueToChoice(f.then);
    if (!choice) { setError('Choose what the rule should do'); return; }
    const actions: RuleActions = {};
    if (choice.kind === 'category') {
      actions.account_id = choice.account_id;
      if (f.tax) actions.tax_code_id = f.tax;
      if (f.pct) actions.business_pct = Number(f.pct);
    } else if (choice.kind === 'personal') {
      actions.is_personal = true;
      actions.personal_category_id = choice.personal_category_id;
    } else if (choice.kind === 'transfer') {
      actions.transfer_account_id = choice.transfer_account_id;
    } else if (choice.kind === 'ignore') {
      actions.ignore = true;
    }
    start(async () => {
      const r = await createRule({ name: f.name.trim() || undefined, conditions, actions });
      if (!r.success) { setError(r.error); return; }
      toastSuccess('Rule saved', 'Autopilot uses it for new transactions.');
      setF(emptyForm());
      setShowForm(false);
      router.refresh();
    });
  }

  function toggle(rule: AutopilotRule) {
    start(async () => {
      const r = await updateRule(rule.id, { is_active: !rule.is_active });
      if (!r.success) toastError('Could not change the rule', r.error);
      router.refresh();
    });
  }

  function remove(rule: AutopilotRule) {
    if (!window.confirm(`Delete the rule "${rule.name}"?`)) return;
    start(async () => {
      const r = await deleteRule(rule.id);
      if (!r.success) toastError('Could not delete the rule', r.error);
      else toastSuccess('Rule deleted');
      router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-screen-md p-4 sm:p-6">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Filter className="h-5 w-5 text-muted-foreground" />
          <h1 className="text-2xl font-extrabold text-foreground">Sorting rules</h1>
        </div>
        {isAdmin && !showForm && (
          <Button size="sm" onClick={() => setShowForm(true)} className="min-h-10"><Plus className="h-4 w-4" /><span className="ml-1">New rule</span></Button>
        )}
      </div>
      <p className="mb-5 text-sm text-muted-foreground">
        Rules tell Autopilot exactly what to do. A rule always wins over Autopilot’s own guesses, and transactions matching
        your rules post automatically (up to $2,500, never in a locked period). Autopilot also makes a rule for you after you
        choose the same thing 3 times.
      </p>

      {showForm && (
        <Card className="mb-5">
          <CardHeader className="pb-3"><CardTitle>New rule</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="r-name">Name (optional)</Label>
              <Input id="r-name" value={f.name} onChange={set('name')} placeholder="e.g. Coffee with clients" maxLength={160} />
            </div>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 text-sm font-semibold text-foreground">When a transaction…</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="r-merchant">Merchant is</Label>
                  <Input id="r-merchant" value={f.merchant} onChange={set('merchant')} placeholder="tim hortons" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="r-keyword">Description contains</Label>
                  <Input id="r-keyword" value={f.keyword} onChange={set('keyword')} placeholder="hortons" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="r-min">Amount from ($)</Label>
                  <Input id="r-min" inputMode="decimal" value={f.amountMin} onChange={set('amountMin')} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="r-max">Amount to ($)</Label>
                  <Input id="r-max" inputMode="decimal" value={f.amountMax} onChange={set('amountMax')} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="r-dir">Money in or out</Label>
                  <select id="r-dir" value={f.direction} onChange={set('direction')} className={selectCls}>
                    <option value="">Either</option>
                    <option value="out">Money out</option>
                    <option value="in">Money in</option>
                  </select>
                </div>
                {ledger && own.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="r-acct">From account</Label>
                    <select id="r-acct" value={f.account} onChange={set('account')} className={selectCls}>
                      <option value="">Any account</option>
                      {own.map((a) => <option key={a.id} value={a.id}>{a.account_name}</option>)}
                    </select>
                  </div>
                )}
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="r-dmin">Day of month from</Label>
                  <Input id="r-dmin" inputMode="numeric" value={f.dayMin} onChange={set('dayMin')} placeholder="1" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="r-dmax">Day of month to</Label>
                  <Input id="r-dmax" inputMode="numeric" value={f.dayMax} onChange={set('dayMax')} placeholder="31" />
                </div>
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 text-sm font-semibold text-foreground">…then</legend>
              <ChoicePicker id="r-then" value={f.then} onChange={(v) => setF((p) => ({ ...p, then: v }))} ledger={ledger} accounts={accounts} categories={categories} />
              {f.then.startsWith('cat:') && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {taxCodes.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="r-tax">Tax code</Label>
                      <select id="r-tax" value={f.tax} onChange={set('tax')} className={selectCls}>
                        <option value="">No tax</option>
                        {taxCodes.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}
                      </select>
                    </div>
                  )}
                  {canSplit && (
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="r-pct">Business use % (rest is personal)</Label>
                      <Input id="r-pct" inputMode="numeric" value={f.pct} onChange={set('pct')} placeholder="100" />
                    </div>
                  )}
                </div>
              )}
            </fieldset>
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex gap-2">
              <Button onClick={save} disabled={pending} className="min-h-10">{pending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save rule</Button>
              <Button variant="ghost" onClick={() => { setShowForm(false); setError(null); }} className="min-h-10">Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {rules.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          Your sorting rules will appear here. Confirm a few transactions and Autopilot offers to make them for you, or add one yourself.
          <a href="/transactions#review" className="mt-2 block min-h-10 font-medium text-accent-teal hover:underline">Review transactions</a>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rules.map((r) => (
            <li key={r.id} className={cn('rounded-lg border border-border bg-card px-4 py-3', !r.is_active && 'opacity-60')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{r.name}</p>
                  <p className="text-xs text-muted-foreground">When {r.when_text || 'anything'} → <span className="text-foreground">{r.then_text}</span></p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {SOURCE_LABEL[r.source]} · used {r.match_count} time{r.match_count === 1 ? '' : 's'}
                  </p>
                </div>
                {isAdmin && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" role="switch" aria-checked={r.is_active} aria-label={r.is_active ? 'Turn rule off' : 'Turn rule on'}
                      disabled={pending} onClick={() => toggle(r)}
                      className={cn('relative inline-flex h-6 w-11 items-center rounded-full transition-colors', r.is_active ? 'bg-accent-teal' : 'bg-muted')}>
                      <span className={cn('inline-block h-4 w-4 rounded-full bg-white transition-transform', r.is_active ? 'translate-x-6' : 'translate-x-1')} />
                    </button>
                    <Button size="sm" variant="ghost" aria-label="Delete rule" disabled={pending} onClick={() => remove(r)} className="min-h-10">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
