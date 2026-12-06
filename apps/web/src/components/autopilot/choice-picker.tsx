'use client';

import type { Choice } from '@/lib/autopilot-types';

export interface PickerAccount {
  id: string;
  account_code: string;
  account_name: string;
  account_type: string;
  account_subtype?: string | null;
}

export interface PickerCategory {
  id: string;
  name: string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  ledger: boolean;
  accounts: PickerAccount[];
  categories: PickerCategory[];
  /** Money in or out — puts the likely accounts first. */
  moneyIn?: boolean;
  allowTransfer?: boolean;
  id?: string;
  className?: string;
}

const selectCls =
  'w-full min-h-10 text-sm border border-border rounded-lg px-3 py-2 outline-none focus:border-accent-teal bg-background text-foreground';

/** Encode a choice as one <select> value. */
export function choiceToValue(c: Choice | null | undefined): string {
  if (!c) return '';
  switch (c.kind) {
    case 'category': return c.account_id ? `cat:${c.account_id}` : '';
    case 'personal': return c.personal_category_id ? `pc:${c.personal_category_id}` : '';
    case 'transfer': return c.transfer_account_id ? `tr:${c.transfer_account_id}` : '';
    case 'ignore': return 'ignore';
    default: return '';
  }
}

export function valueToChoice(v: string): Choice | null {
  if (!v) return null;
  if (v === 'ignore') return { kind: 'ignore' };
  const [k, id] = v.split(':');
  if (k === 'cat') return { kind: 'category', account_id: id };
  if (k === 'pc') return { kind: 'personal', is_personal: true, personal_category_id: id };
  if (k === 'tr') return { kind: 'transfer', transfer_account_id: id };
  return null;
}

/** One dropdown for "what is this?": an account, personal spending, a transfer or ignore. */
export function ChoicePicker({ value, onChange, ledger, accounts, categories, moneyIn, allowTransfer = true, id, className }: Props) {
  const active = accounts;
  const income = active.filter((a) => a.account_type === 'revenue');
  const expense = active.filter((a) => a.account_type === 'expense');
  const own = active.filter((a) => a.account_subtype === 'bank' || a.account_subtype === 'credit_card');
  const equity = active.filter((a) => a.account_type === 'equity');
  const other = active.filter((a) => !['revenue', 'expense', 'equity'].includes(a.account_type) && !own.includes(a));
  const opt = (a: PickerAccount) => <option key={a.id} value={`cat:${a.id}`}>{a.account_code} {a.account_name}</option>;

  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={className ?? selectCls}>
      <option value="">Choose…</option>
      {ledger && (moneyIn ? (
        <>
          <optgroup label="Income">{income.map(opt)}</optgroup>
          <optgroup label="Expenses">{expense.map(opt)}</optgroup>
        </>
      ) : (
        <>
          <optgroup label="Expenses">{expense.map(opt)}</optgroup>
          <optgroup label="Income">{income.map(opt)}</optgroup>
        </>
      ))}
      {ledger && equity.length > 0 && <optgroup label="Owner (personal spending, money you put in)">{equity.map(opt)}</optgroup>}
      {ledger && other.length > 0 && <optgroup label="Other accounts">{other.map(opt)}</optgroup>}
      {categories.length > 0 && (
        <optgroup label="Personal spending">
          {categories.map((c) => <option key={c.id} value={`pc:${c.id}`}>Personal · {c.name}</option>)}
        </optgroup>
      )}
      {ledger && allowTransfer && own.length > 0 && (
        <optgroup label="Transfer or card payment">
          {own.map((a) => <option key={a.id} value={`tr:${a.id}`}>Transfer · {a.account_name}</option>)}
        </optgroup>
      )}
      <option value="ignore">Ignore (not part of the books)</option>
    </select>
  );
}
