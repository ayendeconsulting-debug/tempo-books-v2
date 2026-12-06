'use client';

import * as React from 'react';
import {
  Activity, Ban, CheckCheck, Download, FileStack, Gift, Handshake, Hourglass, Link2, Loader2, MoreHorizontal, Pencil, Plus, Power, Send,
  Settings2, ShieldAlert, ShieldCheck, ThumbsDown, ThumbsUp, Unlock, Wallet, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@tempo/ui/dropdown-menu';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@tempo/ui/sheet';
import { api, apiPost, useApi, withQuery } from '@/lib/api';
import { ago, count, date, dollars, titleCase } from '@/lib/format';
import { useConfirm } from '@/components/confirm';
import {
  type Column, CopyText, DataTable, Empty, Field, Page, PageTitle, Panel, Pill, RefreshButton, Segmented, SelectField, Stat, StatGrid, inputCls, textareaCls,
} from '@/components/kit';
import { Switch, errMsg } from '../shared';

type PartnerStatus = 'pending' | 'approved' | 'rejected';
interface Partner {
  id: string; name: string; type: 'bank' | 'accountant' | 'user' | 'community'; email: string; referral_code: string;
  commission_type: 'percentage' | 'flat'; commission_value: number; is_active: boolean; notes: string | null; created_at: string;
  status: PartnerStatus; company: string | null; website: string | null; audience: string | null; applied_at: string | null;
  decided_at: string | null; decided_by: string | null; decision_reason: string | null;
  payout_method: 'stripe' | 'etransfer' | null; payout_email: string | null; review_hold: boolean; fraud_flags: { at: string; reason: string }[];
  click_count: number; signup_count: number; conversion_count: number; total_earned: number; held: number; payable: number;
}
type CommissionState = 'held' | 'payable' | 'in_payout' | 'paid' | 'voided';
interface Commission {
  id: string; partner_id: string; partner_name: string; referral_code: string; period_start: string; period_end: string;
  mrr_amount: number; commission_amount: number; status: 'accrued' | 'paid' | 'voided'; state: CommissionState; hold_until: string;
  note: string | null; paid_at: string | null; created_at: string;
}
interface RefEvent { id: string; partner_id: string; partner_name: string; referral_code: string; event_type: 'click' | 'signup' | 'trial_start' | 'converted' | 'churned'; user_id: string | null; created_at: string }
interface Batch {
  id: string; month: string; status: 'draft' | 'approved' | 'paid' | 'cancelled'; total: number; partner_count: number; line_count: number;
  created_by: string | null; approved_at: string | null; paid_at: string | null; paid_note: string | null; created_at: string;
}
interface BatchLine { partner_id: string; name: string; email: string; company: string | null; referral_code: string; payout_method: string | null; payout_email: string | null; total: number; lines: number; clawbacks: number }
interface CustomerRef {
  id: string; referrer_name: string | null; referred_name: string | null; referred_email: string | null; code: string;
  status: 'signed_up' | 'held' | 'credited' | 'void'; created_at: string; first_paid_at: string | null; credit_due_at: string | null;
  credited_at: string | null; credit_cents: number | null; discount_coupon: string | null; void_reason: string | null; fraud_flags: { at: string; reason: string }[];
}
interface Program {
  auto_approve: boolean; default_commission_type: 'percentage' | 'flat'; default_commission_value: number; friend_discount_pct: number;
  referrer_credit_months: number; credits_per_year: number; signup_burst_per_day: number;
}

type Tab = 'partners' | 'commissions' | 'payouts' | 'customers' | 'activity';
const PARTNER_TYPES: Partner['type'][] = ['bank', 'accountant', 'user', 'community'];
const EVENT_LABEL: Record<RefEvent['event_type'], string> = { click: 'Link click', signup: 'Sign-up', trial_start: 'Checkout started', converted: 'Became paying', churned: 'Cancelled' };
const STATE: Record<CommissionState, { label: string; tone: 'neutral' | 'good' | 'bad' | 'warn' | 'info' }> = {
  held: { label: 'On hold', tone: 'warn' }, payable: { label: 'Payable', tone: 'info' }, in_payout: { label: 'In payout', tone: 'info' },
  paid: { label: 'Paid', tone: 'good' }, voided: { label: 'Voided', tone: 'neutral' },
};
const rate = (x: { commission_type: string; commission_value: number }) => (x.commission_type === 'percentage' ? `${Number(x.commission_value)}% of payments` : `${dollars(x.commission_value)} a month`);

/** Phase 40.7 / 40.9 D — partners (applications, fraud review), commissions, monthly payouts and customer referrals. */
export function ReferralsClient() {
  const [tab, setTab] = React.useState<Tab>('partners');
  const [programOpen, setProgramOpen] = React.useState(false);
  const partners = useApi<Partner[]>('referrals/partners');
  const p = partners.data ?? [];
  const loading = partners.loading && !partners.data;
  const pending = p.filter((x) => x.status === 'pending').length;
  const sum = (k: 'held' | 'payable' | 'total_earned') => p.reduce((a, x) => a + Number(x[k] ?? 0), 0);

  return (
    <Page>
      <PageTitle eyebrow="Growth" title="Referrals"
        description="Partners and customers who send people to Tempo, what they have earned, and the monthly payouts you approve and send yourself."
        actions={<Button size="sm" variant="outline" onClick={() => setProgramOpen(true)}><Settings2 className="h-4 w-4" />Program</Button>} />
      <div className="flex flex-col gap-6">
        <StatGrid>
          <Stat label="Active partners" icon={<Handshake />} loading={loading} value={count(p.filter((x) => x.is_active && x.status === 'approved').length)} note={pending ? `${count(pending)} waiting for review` : `${count(p.length)} in total`} />
          <Stat label="Sign-ups" icon={<Activity />} loading={loading} value={count(p.reduce((a, x) => a + Number(x.signup_count), 0))} note={`${count(p.reduce((a, x) => a + Number(x.conversion_count), 0))} became paying`} />
          <Stat label="On hold (30 days)" icon={<Hourglass />} loading={loading} value={dollars(sum('held'))} />
          <Stat label="Ready to pay" icon={<Wallet />} loading={loading} value={dollars(sum('payable'))} note={`${dollars(sum('total_earned'))} earned in total`} />
        </StatGrid>
        <Segmented label="Section" value={tab} onChange={setTab} options={[
          { value: 'partners', label: 'Partners', count: pending || undefined }, { value: 'commissions', label: 'Commissions' },
          { value: 'payouts', label: 'Payouts' }, { value: 'customers', label: 'Customer referrals' }, { value: 'activity', label: 'Activity' },
        ]} />
        {tab === 'partners' ? <Partners q={partners} />
          : tab === 'commissions' ? <Commissions partners={p} onChange={() => void partners.reload()} />
            : tab === 'payouts' ? <Payouts onChange={() => void partners.reload()} />
              : tab === 'customers' ? <CustomerReferrals />
                : <ActivityLog partners={p} />}
      </div>
      <ProgramSheet open={programOpen} onClose={() => setProgramOpen(false)} />
    </Page>
  );
}

// ── Partners ────────────────────────────────────────────────────────────

function partnerPill(x: Partner) {
  if (x.status === 'pending') return <Pill tone="warn" dot>Needs review</Pill>;
  if (x.status === 'rejected') return <Pill tone="neutral">Rejected</Pill>;
  if (x.review_hold) return <Pill tone="bad" dot>Payouts held</Pill>;
  return <Pill tone={x.is_active ? 'good' : 'neutral'} dot>{x.is_active ? 'Active' : 'Paused'}</Pill>;
}

function Partners({ q }: { q: ReturnType<typeof useApi<Partner[]>> }) {
  const confirm = useConfirm();
  const [editing, setEditing] = React.useState<Partner | 'new' | null>(null);
  const [filter, setFilter] = React.useState<'all' | PartnerStatus | 'hold'>('all');
  const rows = (q.data ?? []).filter((x) => filter === 'all' || (filter === 'hold' ? x.review_hold : x.status === filter));

  async function copyLink(x: Partner) {
    try {
      const r = await apiPost<{ url?: string }>(`referrals/partners/${x.id}/generate-link`);
      if (!r.url) throw new Error('No link returned');
      await navigator.clipboard.writeText(r.url);
      toast.success('Dashboard link copied', { description: 'Anyone with this link can see the partner dashboard.' });
    } catch (e) { toast.error('Could not make a link', { description: errMsg(e) }); }
  }

  function sendLink(x: Partner) {
    confirm({ title: `Email ${x.name} their dashboard link?`, confirmLabel: 'Send email', details: [{ label: 'To', value: x.email }] }, async () => {
      try {
        const r = await apiPost<{ sent?: boolean }>(`referrals/partners/${x.id}/send-link`);
        if (r.sent === false) throw new Error('The email was not sent');
        toast.success('Link emailed', { description: x.email });
      } catch (e) { toast.error('Could not send', { description: errMsg(e) }); }
    });
  }

  function act(x: Partner, path: string, title: string, opts: { description?: string; destructive?: boolean; done: string }) {
    confirm({ title, description: opts.description, destructive: opts.destructive, confirmLabel: titleCase(path.replace('-', ' ')) }, async () => {
      try {
        await apiPost(`admin/referrals/partners/${x.id}/${path}`, {});
        toast.success(opts.done);
        await q.reload();
      } catch (e) { toast.error('Could not change it', { description: errMsg(e) }); }
    });
  }

  function toggle(x: Partner) {
    confirm({ title: x.is_active ? `Pause ${x.name}?` : `Turn ${x.name} back on?`, destructive: x.is_active, confirmLabel: x.is_active ? 'Pause' : 'Turn on',
      description: x.is_active ? 'Their link stops tracking new sign-ups. Earned commission stays.' : 'Their link tracks sign-ups again.' }, async () => {
      try {
        await api(`referrals/partners/${x.id}`, { method: 'PATCH', body: { is_active: !x.is_active } });
        q.setData((d) => (d ?? []).map((y) => (y.id === x.id ? { ...y, is_active: !x.is_active } : y)));
        toast.success(x.is_active ? 'Partner paused' : 'Partner on');
      } catch (e) { toast.error('Could not change it', { description: errMsg(e) }); }
    });
  }

  const columns: Column<Partner>[] = [
    { key: 'name', header: 'Partner', cell: (x) => <div className="min-w-0"><p className="truncate font-medium text-foreground">{x.name}{x.company ? <span className="text-muted-foreground"> · {x.company}</span> : null}</p><p className="truncate text-[12px] text-muted-foreground">{x.email}</p></div> },
    { key: 'code', header: 'Code', hideBelow: 'md', cell: (x) => <CopyText value={x.referral_code} /> },
    { key: 'rate', header: 'Commission', hideBelow: 'lg', cell: (x) => <span className="text-[13px] text-muted-foreground">{rate(x)}</span> },
    { key: 'funnel', header: 'Clicks · sign-ups · paying', hideBelow: 'sm', cell: (x) => <span className="tabular-nums text-[13px]">{count(x.click_count)} · {count(x.signup_count)} · {count(x.conversion_count)}</span> },
    { key: 'owed', header: 'Held · payable', align: 'right', hideBelow: 'md', cell: (x) => <span className="tabular-nums text-[13px]">{dollars(x.held)} · {dollars(x.payable)}</span> },
    { key: 'status', header: 'Status', cell: partnerPill },
    {
      key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right', width: '56px',
      cell: (x) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" aria-label={`Actions for ${x.name}`} onClick={(e) => e.stopPropagation()}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            {x.status !== 'approved' ? (
              <DropdownMenuItem onSelect={() => act(x, 'approve', `Approve ${x.name}?`, { description: 'Their link goes live and they get the welcome email with their link and dashboard.', done: 'Partner approved' })}><ThumbsUp className="h-4 w-4" />Approve</DropdownMenuItem>
            ) : null}
            {x.status === 'pending' ? (
              <DropdownMenuItem onSelect={() => act(x, 'reject', `Reject ${x.name}?`, { description: 'No email is sent. You can approve them later.', destructive: true, done: 'Application rejected' })}><ThumbsDown className="h-4 w-4" />Reject</DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onSelect={() => setEditing(x)}><Pencil className="h-4 w-4" />Details and edit</DropdownMenuItem>
            {x.status === 'approved' ? (<>
              <DropdownMenuItem onSelect={() => void copyLink(x)}><Link2 className="h-4 w-4" />Copy dashboard link</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => sendLink(x)}><Send className="h-4 w-4" />Email dashboard link</DropdownMenuItem>
              <DropdownMenuSeparator />
              {x.review_hold
                ? <DropdownMenuItem onSelect={() => act(x, 'clear-review', `Release ${x.name}'s payouts?`, { description: 'Their payable commission goes into the next payout batch.', done: 'Review cleared' })}><ShieldCheck className="h-4 w-4" />Clear review hold</DropdownMenuItem>
                : <DropdownMenuItem onSelect={() => act(x, 'hold', `Hold ${x.name}'s payouts for review?`, { description: 'Commission keeps building up but stays out of payout batches until you clear it.', destructive: true, done: 'Payouts held' })}><ShieldAlert className="h-4 w-4" />Hold payouts for review</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => toggle(x)}><Power className="h-4 w-4" />{x.is_active ? 'Pause' : 'Turn on'}</DropdownMenuItem>
            </>) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <Panel flush title="Partners" actions={<>
      <SelectField label="Show" value={filter} onChange={(v) => setFilter(v as typeof filter)} options={[
        { value: 'all', label: 'All partners' }, { value: 'pending', label: 'Needs review' }, { value: 'approved', label: 'Approved' },
        { value: 'hold', label: 'Payouts held' }, { value: 'rejected', label: 'Rejected' },
      ]} />
      <RefreshButton onClick={q.reload} loading={q.loading} />
      <Button size="sm" onClick={() => setEditing('new')}><Plus className="h-4 w-4" />Add partner</Button>
    </>}>
      <DataTable columns={columns} rows={q.data ? rows : undefined} rowKey={(x) => x.id} loading={q.loading} error={q.error} onRetry={q.reload} onRowClick={(x) => setEditing(x)}
        empty={<Empty icon={<Handshake />} title={filter === 'pending' ? 'No applications waiting' : 'No partners yet'} description="People apply at gettempo.ca/partners/apply. You can also add a partner here." />} />
      <PartnerEditor target={editing} onClose={() => setEditing(null)} onSaved={() => void q.reload()} />
    </Panel>
  );
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 50);

function PartnerEditor({ target, onClose, onSaved }: { target: Partner | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const editing = target && target !== 'new' ? target : null;
  const blank = { name: '', type: 'accountant' as Partner['type'], email: '', referral_code: '', commission_type: 'percentage' as Partner['commission_type'], commission_value: '10', notes: '', payout_method: 'etransfer', payout_email: '' };
  const [f, setF] = React.useState(blank);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!target) return;
    setF(editing ? {
      name: editing.name, type: editing.type, email: editing.email, referral_code: editing.referral_code, commission_type: editing.commission_type,
      commission_value: String(editing.commission_value), notes: editing.notes ?? '', payout_method: editing.payout_method ?? 'etransfer', payout_email: editing.payout_email ?? '',
    } : blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, editing]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function save() {
    const value = parseFloat(f.commission_value);
    if (!f.name.trim() || !f.email.trim()) { toast.error('Name and email are required'); return; }
    if (Number.isNaN(value) || value < 0) { toast.error('Commission must be zero or more'); return; }
    setBusy(true);
    try {
      const payout = { payout_method: f.payout_method || null, payout_email: f.payout_email.trim() || null };
      if (editing) await api(`referrals/partners/${editing.id}`, { method: 'PATCH', body: { email: f.email.trim(), commission_type: f.commission_type, commission_value: value, notes: f.notes.trim(), ...payout } });
      else await apiPost('referrals/partners', { name: f.name.trim(), type: f.type, email: f.email.trim(), referral_code: f.referral_code.trim() || slug(f.name), commission_type: f.commission_type, commission_value: value, notes: f.notes.trim() || undefined, ...payout });
      toast.success(editing ? 'Partner saved' : 'Partner added');
      onSaved();
      onClose();
    } catch (e) { toast.error('Could not save', { description: errMsg(e) }); }
    finally { setBusy(false); }
  }

  return (
    <Sheet open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right">
        <SheetHeader><SheetTitle>{editing ? editing.name : 'Add partner'}</SheetTitle><SheetDescription>{editing ? 'Name, type and code cannot change once links are out.' : 'The code becomes their link, for example gettempo.ca/sign-up?ref=code.'}</SheetDescription></SheetHeader>
        <SheetBody className="flex flex-col gap-4">
          {editing && (editing.audience || editing.decision_reason || editing.fraud_flags?.length) ? (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3 text-[13px]">
              {editing.audience ? <p><span className="font-medium text-foreground">Who they would refer: </span><span className="text-muted-foreground">{editing.audience}</span></p> : null}
              {editing.website ? <p><span className="font-medium text-foreground">Website: </span><span className="text-muted-foreground">{editing.website}</span></p> : null}
              {editing.decision_reason ? <p><span className="font-medium text-foreground">{editing.status === 'pending' ? 'Why it needs review: ' : 'Decision: '}</span><span className="text-muted-foreground">{editing.decision_reason}{editing.decided_by === 'rule' ? ' (by rule)' : ''}</span></p> : null}
              {editing.fraud_flags?.length ? (
                <div><p className="font-medium text-foreground">Fraud checks</p><ul className="mt-1 list-disc pl-5 text-muted-foreground">{editing.fraud_flags.slice(-5).map((fl, i) => <li key={i}>{date(fl.at)}: {fl.reason}</li>)}</ul></div>
              ) : null}
            </div>
          ) : null}
          <Field label="Name" required><input value={f.name} onChange={set('name')} disabled={!!editing} className={inputCls} /></Field>
          <Field label="Email" required><input type="email" value={f.email} onChange={set('email')} className={inputCls} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type"><select value={f.type} onChange={set('type')} disabled={!!editing} className={inputCls}>{PARTNER_TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</select></Field>
            <Field label="Referral code" hint={editing ? undefined : 'Leave blank to use the name'}><input value={f.referral_code} onChange={set('referral_code')} disabled={!!editing} placeholder={slug(f.name) || 'code'} className={`${inputCls} font-mono`} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Commission"><select value={f.commission_type} onChange={set('commission_type')} className={inputCls}><option value="percentage">Percent of each payment</option><option value="flat">Flat amount a month</option></select></Field>
            <Field label={f.commission_type === 'percentage' ? 'Percent' : 'Dollars'}><input type="number" min={0} step="0.01" value={f.commission_value} onChange={set('commission_value')} className={inputCls} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Paid by"><select value={f.payout_method} onChange={set('payout_method')} className={inputCls}><option value="etransfer">Interac e-Transfer</option><option value="stripe">Stripe</option></select></Field>
            <Field label="Pay to email" hint="Blank uses their email"><input type="email" value={f.payout_email} onChange={set('payout_email')} className={inputCls} /></Field>
          </div>
          <Field label="Notes"><textarea value={f.notes} onChange={set('notes')} rows={3} className={textareaCls} /></Field>
        </SheetBody>
        <SheetFooter className="flex-row justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{editing ? 'Save' : 'Add partner'}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

// ── Commissions ─────────────────────────────────────────────────────────

function Commissions({ partners, onChange }: { partners: Partner[]; onChange: () => void }) {
  const confirm = useConfirm();
  const [partnerId, setPartnerId] = React.useState('');
  const [state, setState] = React.useState<'all' | CommissionState>('held');
  const c = useApi<Commission[]>(withQuery('referrals/commissions', { partnerId }));
  const all = c.data ?? [];
  const rows = all.filter((x) => state === 'all' || x.state === state);
  const counts = (s: CommissionState) => all.filter((x) => x.state === s).length;

  function release(x: Commission) {
    confirm({ title: 'Release the 30-day hold?', description: 'This line becomes payable now and joins the next payout batch. Only do this when you are sure the payment will not be refunded.',
      typeToConfirm: 'release', confirmLabel: 'Release hold', details: [{ label: 'Partner', value: x.partner_name }, { label: 'Commission', value: dollars(x.commission_amount) }] }, async () => {
      try {
        await apiPost(`admin/referrals/commissions/${x.id}/release`, {});
        toast.success('Hold released');
        await c.reload(); onChange();
      } catch (e) { toast.error('Could not release', { description: errMsg(e) }); }
    });
  }

  function voidIt(x: Commission) {
    confirm({ title: 'Void this commission?', destructive: true, confirmLabel: 'Void', description: 'It is no longer owed. This cannot be undone here.',
      details: [{ label: 'Partner', value: x.partner_name }, { label: 'Commission', value: dollars(x.commission_amount) }] }, async () => {
      try {
        await apiPost('referrals/commissions/bulk-update', { ids: [x.id], status: 'voided' });
        toast.success('Voided');
        await c.reload(); onChange();
      } catch (e) { toast.error('Could not void', { description: errMsg(e) }); }
    });
  }

  const columns: Column<Commission>[] = [
    { key: 'partner', header: 'Partner', cell: (x) => <div className="min-w-0"><p className="truncate font-medium text-foreground">{x.partner_name}</p><p className="truncate text-[12px] text-muted-foreground">{x.note ?? `Payment of ${dollars(x.mrr_amount)}`}</p></div> },
    { key: 'earned', header: 'Earned', hideBelow: 'md', cell: (x) => <span className="text-[13px] text-muted-foreground">{date(x.created_at)}</span> },
    { key: 'amount', header: 'Commission', align: 'right', cell: (x) => <span className={Number(x.commission_amount) < 0 ? 'font-medium text-danger' : 'font-medium'}>{dollars(x.commission_amount)}</span> },
    { key: 'state', header: 'Status', cell: (x) => <span className="flex flex-col items-start gap-0.5"><Pill tone={STATE[x.state].tone}>{STATE[x.state].label}</Pill>{x.state === 'held' ? <span className="text-[11px] text-muted-foreground">until {date(x.hold_until)}</span> : x.paid_at ? <span className="text-[11px] text-muted-foreground">{date(x.paid_at)}</span> : null}</span> },
    {
      key: 'act', header: <span className="sr-only">Actions</span>, align: 'right', width: '96px',
      cell: (x) => x.state === 'held' || x.state === 'payable' ? (
        <span className="flex justify-end gap-1">
          {x.state === 'held' ? <Button variant="ghost" size="sm" aria-label="Release hold" title="Release hold" onClick={(e) => { e.stopPropagation(); release(x); }}><Unlock className="h-4 w-4" /></Button> : null}
          <Button variant="ghost" size="sm" aria-label="Void" title="Void" className="text-muted-foreground hover:text-danger" onClick={(e) => { e.stopPropagation(); voidIt(x); }}><Ban className="h-4 w-4" /></Button>
        </span>
      ) : null,
    },
  ];

  return (
    <Panel flush>
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <Segmented label="Status" value={state} onChange={setState} options={[
          { value: 'held', label: 'On hold', count: counts('held') }, { value: 'payable', label: 'Payable', count: counts('payable') },
          { value: 'in_payout', label: 'In payout', count: counts('in_payout') }, { value: 'paid', label: 'Paid' }, { value: 'voided', label: 'Voided' }, { value: 'all', label: 'All' },
        ]} />
        <div className="flex gap-2"><SelectField label="Partner" value={partnerId} onChange={setPartnerId} options={[{ value: '', label: 'All partners' }, ...partners.map((x) => ({ value: x.id, label: x.name }))]} /><RefreshButton onClick={c.reload} loading={c.loading} /></div>
      </div>
      <p className="border-b border-border px-5 py-3 text-[13px] text-muted-foreground">Each payment's commission is held 30 days in case of refunds. A refund voids unpaid commission, or adds a negative line to the partner's next payout if it was already paid.</p>
      <DataTable columns={columns} rows={c.data ? rows : undefined} rowKey={(x) => x.id} loading={c.loading} error={c.error} onRetry={c.reload}
        empty={<Empty icon={<Wallet />} title="Nothing here" description="Commission is added each time a referred business pays." />} />
    </Panel>
  );
}

// ── Payouts ─────────────────────────────────────────────────────────────

const BATCH_TONE: Record<Batch['status'], 'neutral' | 'good' | 'warn' | 'info'> = { draft: 'warn', approved: 'info', paid: 'good', cancelled: 'neutral' };
const monthLabel = (m: string) => new Date(`${m.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function Payouts({ onChange }: { onChange: () => void }) {
  const confirm = useConfirm();
  const b = useApi<Batch[]>('admin/referrals/payouts');
  const [open, setOpen] = React.useState<Batch | null>(null);
  const [building, setBuilding] = React.useState(false);

  async function build() {
    setBuilding(true);
    try {
      const r = await apiPost<{ batch: Batch | null; message: string }>('admin/referrals/payouts/build', {});
      if (r.batch) { toast.success('Draft batch ready', { description: r.message }); await b.reload(); setOpen(r.batch); }
      else toast.info(r.message);
    } catch (e) { toast.error('Could not build a batch', { description: errMsg(e) }); }
    finally { setBuilding(false); }
  }

  const columns: Column<Batch>[] = [
    { key: 'month', header: 'Payout', cell: (x) => <div><p className="font-medium text-foreground">{monthLabel(x.month)}</p><p className="text-[12px] text-muted-foreground">{x.created_by === 'schedule' ? 'Drafted automatically' : 'Drafted by an admin'} {ago(x.created_at)}</p></div> },
    { key: 'partners', header: 'Partners', align: 'right', hideBelow: 'sm', cell: (x) => count(x.partner_count) },
    { key: 'total', header: 'Total', align: 'right', cell: (x) => <span className="font-medium">{dollars(x.total)}</span> },
    { key: 'status', header: 'Status', cell: (x) => <Pill tone={BATCH_TONE[x.status]} dot>{titleCase(x.status)}</Pill> },
  ];

  return (
    <Panel flush title="Monthly payouts" actions={<><RefreshButton onClick={b.reload} loading={b.loading} /><Button size="sm" onClick={build} disabled={building}>{building ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileStack className="h-4 w-4" />}Build this month's batch</Button></>}>
      <p className="border-b border-border px-5 py-3 text-[13px] text-muted-foreground">On the 1st of each month a draft batch is made from commission past its 30-day hold. Nothing is paid automatically: approve the batch (partners get their statement), send the money yourself by Stripe or Interac e-Transfer, then mark it paid.</p>
      <DataTable columns={columns} rows={b.data} rowKey={(x) => x.id} loading={b.loading} error={b.error} onRetry={b.reload} onRowClick={setOpen}
        empty={<Empty icon={<FileStack />} title="No payouts yet" description="Batches appear here on the 1st of each month, or when you build one." />} />
      <BatchSheet batch={open} onClose={() => setOpen(null)} onChanged={async () => { await b.reload(); onChange(); }} confirm={confirm} />
    </Panel>
  );
}

function BatchSheet({ batch, onClose, onChanged, confirm }: { batch: Batch | null; onClose: () => void; onChanged: () => Promise<void>; confirm: ReturnType<typeof useConfirm> }) {
  const d = useApi<{ batch: Batch; partners: BatchLine[] }>(batch ? `admin/referrals/payouts/${batch.id}` : null);
  const [note, setNote] = React.useState('');
  const cur = d.data?.batch ?? batch;
  const lines = d.data?.partners ?? [];

  function run(path: 'approve' | 'mark-paid' | 'cancel') {
    if (!cur) return;
    const total = dollars(cur.total);
    const copy = {
      approve: { title: `Approve the ${monthLabel(cur.month)} payout?`, description: 'Each partner in the batch gets their monthly statement by email. No money moves: you send it yourself next.', confirmLabel: 'Approve', typeToConfirm: 'approve', destructive: false },
      'mark-paid': { title: 'Mark this batch as paid?', description: 'Only after you have sent every payment yourself. The commissions are recorded as paid.', confirmLabel: 'Mark paid', typeToConfirm: 'paid', destructive: false },
      cancel: { title: 'Cancel this batch?', description: 'The commissions go back to payable and can be picked up by a new batch.', confirmLabel: 'Cancel batch', typeToConfirm: undefined, destructive: true },
    }[path];
    confirm({ ...copy, details: [{ label: 'Partners', value: count(cur.partner_count) }, { label: 'Total', value: total }] }, async () => {
      try {
        await apiPost(`admin/referrals/payouts/${cur.id}/${path}`, path === 'mark-paid' ? { note } : {});
        toast.success(path === 'approve' ? 'Approved, statements sent' : path === 'mark-paid' ? 'Marked paid' : 'Batch cancelled');
        await d.reload(); await onChanged();
        if (path === 'cancel') onClose();
      } catch (e) { toast.error('Could not update', { description: errMsg(e) }); }
    });
  }

  async function download() {
    if (!cur) return;
    try {
      const res = await fetch(`/api/tempo/admin/referrals/payouts/${cur.id}/csv`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url; a.download = `tempo-partner-payout-${cur.month.slice(0, 7)}.csv`; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { toast.error('Could not download', { description: errMsg(e) }); }
  }

  const columns: Column<BatchLine>[] = [
    { key: 'name', header: 'Partner', cell: (x) => <div className="min-w-0"><p className="truncate font-medium text-foreground">{x.name}</p><p className="truncate text-[12px] text-muted-foreground">{x.payout_method === 'stripe' ? 'Stripe' : 'e-Transfer'} to {x.payout_email || x.email}</p></div> },
    { key: 'total', header: 'Amount', align: 'right', cell: (x) => <span className="font-medium">{dollars(x.total)}{Number(x.clawbacks) < 0 ? <span className="block text-[11px] text-muted-foreground">after {dollars(x.clawbacks)} refunds</span> : null}</span> },
  ];

  return (
    <Sheet open={!!batch} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{cur ? `${monthLabel(cur.month)} payout` : 'Payout'}</SheetTitle>
          <SheetDescription>{cur ? `${dollars(cur.total)} to ${count(cur.partner_count)} partner${cur.partner_count === 1 ? '' : 's'} · ${titleCase(cur.status)}` : ''}</SheetDescription>
        </SheetHeader>
        <SheetBody className="flex flex-col gap-4">
          <DataTable columns={columns} rows={d.data ? lines : undefined} rowKey={(x) => x.partner_id} loading={d.loading} error={d.error} onRetry={d.reload} minWidth={320}
            empty={<Empty title="No lines" />} />
          {cur?.status === 'approved' ? <Field label="Payment note (optional)" hint="For example: e-Transfers sent Dec 2"><input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field> : null}
          {cur?.paid_note ? <p className="text-[13px] text-muted-foreground">Note: {cur.paid_note}</p> : null}
        </SheetBody>
        <SheetFooter className="flex-row flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={download}><Download className="h-4 w-4" />CSV</Button>
          {cur && (cur.status === 'draft' || cur.status === 'approved') ? <Button variant="ghost" className="text-danger hover:text-danger" onClick={() => run('cancel')}><X className="h-4 w-4" />Cancel</Button> : null}
          {cur?.status === 'draft' ? <Button onClick={() => run('approve')}><CheckCheck className="h-4 w-4" />Approve</Button> : null}
          {cur?.status === 'approved' ? <Button onClick={() => run('mark-paid')}><Wallet className="h-4 w-4" />Mark paid</Button> : null}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

// ── Customer referrals ──────────────────────────────────────────────────

const CR_LABEL: Record<CustomerRef['status'], { label: string; tone: 'neutral' | 'good' | 'warn' | 'info' }> = {
  signed_up: { label: 'Joined', tone: 'neutral' }, held: { label: 'Paid, credit on hold', tone: 'warn' }, credited: { label: 'Credited', tone: 'good' }, void: { label: 'Void', tone: 'neutral' },
};

function CustomerReferrals() {
  const confirm = useConfirm();
  const [status, setStatus] = React.useState('');
  const r = useApi<CustomerRef[]>(withQuery('admin/referrals/customer-referrals', { status }));

  function creditNow(x: CustomerRef) {
    confirm({ title: 'Give the referrer their credit now?', description: 'Skips the rest of the 30-day hold and adds one month of their plan to their Stripe balance. It comes off their next bill.',
      typeToConfirm: 'credit', confirmLabel: 'Credit now', details: [{ label: 'Referrer', value: x.referrer_name ?? '—' }, { label: 'Friend', value: x.referred_name ?? x.referred_email ?? '—' }] }, async () => {
      try {
        const out = await apiPost<{ status: string; reason?: string | null }>(`admin/referrals/customer-referrals/${x.id}/credit-now`, {});
        if (out.status === 'credited') toast.success('Credit added'); else toast.error('Not credited', { description: out.reason ?? undefined });
        await r.reload();
      } catch (e) { toast.error('Could not credit', { description: errMsg(e) }); }
    });
  }

  function voidIt(x: CustomerRef) {
    confirm({ title: 'Void this referral?', destructive: true, confirmLabel: 'Void', description: 'The referrer will not get a credit for this friend.' }, async () => {
      try { await apiPost(`admin/referrals/customer-referrals/${x.id}/void`, { reason: 'voided by an admin' }); toast.success('Voided'); await r.reload(); }
      catch (e) { toast.error('Could not void', { description: errMsg(e) }); }
    });
  }

  const columns: Column<CustomerRef>[] = [
    { key: 'ref', header: 'Referrer', cell: (x) => <div className="min-w-0"><p className="truncate font-medium text-foreground">{x.referrer_name ?? '—'}</p><p className="font-mono text-[12px] text-muted-foreground">{x.code}</p></div> },
    { key: 'friend', header: 'Friend', hideBelow: 'sm', cell: (x) => <div className="min-w-0"><p className="truncate text-foreground">{x.referred_name ?? '—'}</p><p className="truncate text-[12px] text-muted-foreground">{x.referred_email ?? ''}</p></div> },
    { key: 'status', header: 'Status', cell: (x) => <span className="flex flex-col items-start gap-0.5"><Pill tone={CR_LABEL[x.status].tone}>{CR_LABEL[x.status].label}</Pill>
      <span className="text-[11px] text-muted-foreground">{x.status === 'held' && x.credit_due_at ? `credit ${date(x.credit_due_at)}` : x.status === 'credited' && x.credit_cents ? `${dollars(x.credit_cents / 100)} on ${date(x.credited_at!)}` : x.status === 'void' ? x.void_reason : `joined ${ago(x.created_at)}`}</span></span> },
    { key: 'flags', header: 'Checks', hideBelow: 'md', cell: (x) => x.fraud_flags?.length ? <Pill tone="bad">{x.fraud_flags[x.fraud_flags.length - 1].reason}</Pill> : <span className="text-[13px] text-muted-foreground">Clear</span> },
    {
      key: 'act', header: <span className="sr-only">Actions</span>, align: 'right', width: '96px',
      cell: (x) => x.status === 'held' || x.status === 'signed_up' ? (
        <span className="flex justify-end gap-1">
          {x.status === 'held' ? <Button variant="ghost" size="sm" aria-label="Credit now" title="Credit now" onClick={() => creditNow(x)}><Gift className="h-4 w-4" /></Button> : null}
          <Button variant="ghost" size="sm" aria-label="Void" title="Void" className="text-muted-foreground hover:text-danger" onClick={() => voidIt(x)}><Ban className="h-4 w-4" /></Button>
        </span>
      ) : null,
    },
  ];

  return (
    <Panel flush title="Customer referrals" actions={<>
      <SelectField label="Status" value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, { value: 'signed_up', label: 'Joined' }, { value: 'held', label: 'Credit on hold' }, { value: 'credited', label: 'Credited' }, { value: 'void', label: 'Void' }]} />
      <RefreshButton onClick={r.reload} loading={r.loading} />
    </>}>
      <p className="border-b border-border px-5 py-3 text-[13px] text-muted-foreground">Every business has a link in Settings. The friend gets their first month discounted at checkout; the referrer gets a month of credit once the friend's first payment has cleared 30 days. Self-referrals, same-card payments and refunds are voided automatically.</p>
      <DataTable columns={columns} rows={r.data} rowKey={(x) => x.id} loading={r.loading} error={r.error} onRetry={r.reload}
        empty={<Empty icon={<Gift />} title="No customer referrals yet" description="They appear when someone signs up with a customer's link." />} />
    </Panel>
  );
}

// ── Activity ────────────────────────────────────────────────────────────

function ActivityLog({ partners }: { partners: Partner[] }) {
  const [partnerId, setPartnerId] = React.useState('');
  const [eventType, setEventType] = React.useState('');
  const ev = useApi<RefEvent[]>(withQuery('referrals/events', { partnerId, eventType }));
  const columns: Column<RefEvent>[] = [
    { key: 'when', header: 'When', width: '140px', cell: (e) => <span className="text-muted-foreground">{ago(e.created_at)}</span> },
    { key: 'type', header: 'What', cell: (e) => <Pill tone={e.event_type === 'converted' ? 'good' : e.event_type === 'churned' ? 'bad' : e.event_type === 'signup' ? 'info' : 'neutral'}>{EVENT_LABEL[e.event_type] ?? e.event_type}</Pill> },
    { key: 'partner', header: 'Partner', cell: (e) => <span className="text-foreground">{e.partner_name}</span> },
    { key: 'code', header: 'Code', hideBelow: 'md', cell: (e) => <span className="font-mono text-[12px] text-muted-foreground">{e.referral_code}</span> },
  ];
  return (
    <Panel flush title="Activity" actions={<>
      <SelectField label="Partner" value={partnerId} onChange={setPartnerId} options={[{ value: '', label: 'All partners' }, ...partners.map((x) => ({ value: x.id, label: x.name }))]} />
      <SelectField label="Event" value={eventType} onChange={setEventType} options={[{ value: '', label: 'All events' }, ...Object.entries(EVENT_LABEL).map(([k, v]) => ({ value: k, label: v }))]} />
    </>}>
      <DataTable columns={columns} rows={ev.data} rowKey={(e) => e.id} loading={ev.loading} error={ev.error} onRetry={ev.reload} minWidth={480}
        empty={<Empty icon={<Activity />} title="No activity" description="Clicks and sign-ups from partner links show up here." />} />
    </Panel>
  );
}

// ── Program settings ────────────────────────────────────────────────────

function ProgramSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const q = useApi<Program>(open ? 'admin/referrals/program' : null);
  const [f, setF] = React.useState<Program | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (q.data) setF(q.data); }, [q.data]);
  const num = (k: keyof Program) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => (p ? { ...p, [k]: Number(e.target.value) } : p));

  async function save() {
    if (!f) return;
    setBusy(true);
    try {
      const saved = await api<Program>('admin/referrals/program', { method: 'PUT', body: f });
      setF(saved);
      toast.success('Program saved');
      onClose();
    } catch (e) { toast.error('Could not save', { description: errMsg(e) }); }
    finally { setBusy(false); }
  }

  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right">
        <SheetHeader><SheetTitle>Referral program</SheetTitle><SheetDescription>Applies to new partners and new referrals. Existing partners keep their own rate.</SheetDescription></SheetHeader>
        <SheetBody className="flex flex-col gap-5">
          {!f ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : (<>
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-sm font-medium text-foreground">Approve partners by rule</p><p className="text-[13px] text-muted-foreground">Approve an application right away when it has a business email matching its website, a real description, and no warning signs. Anything else waits for you.</p></div>
              <Switch on={f.auto_approve} label="Approve partners by rule" onChange={() => setF({ ...f, auto_approve: !f.auto_approve })} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="New partner commission"><select value={f.default_commission_type} onChange={(e) => setF({ ...f, default_commission_type: e.target.value as Program['default_commission_type'] })} className={inputCls}><option value="percentage">Percent of each payment</option><option value="flat">Flat amount a month</option></select></Field>
              <Field label={f.default_commission_type === 'percentage' ? 'Percent' : 'Dollars'}><input type="number" min={0} step="0.01" value={f.default_commission_value} onChange={num('default_commission_value')} className={inputCls} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Friend's first-month discount (%)"><input type="number" min={0} max={100} value={f.friend_discount_pct} onChange={num('friend_discount_pct')} className={inputCls} /></Field>
              <Field label="Referrer credit (months)"><input type="number" min={0} max={12} value={f.referrer_credit_months} onChange={num('referrer_credit_months')} className={inputCls} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Most credits per business a year"><input type="number" min={0} value={f.credits_per_year} onChange={num('credits_per_year')} className={inputCls} /></Field>
              <Field label="Hold a partner after this many sign-ups in 24h"><input type="number" min={1} value={f.signup_burst_per_day} onChange={num('signup_burst_per_day')} className={inputCls} /></Field>
            </div>
            <p className="text-[13px] text-muted-foreground">Commission and the referrer's credit always wait 30 days after a payment, in case of refunds.</p>
          </>)}
        </SheetBody>
        <SheetFooter className="flex-row justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || !f}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
