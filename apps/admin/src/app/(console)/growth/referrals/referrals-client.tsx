'use client';

import * as React from 'react';
import { Activity, Ban, CheckCheck, Handshake, Link2, Loader2, MoreHorizontal, Pencil, Plus, Power, Send, Wallet } from 'lucide-react';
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
import { errMsg } from '../shared';

interface Partner {
  id: string; name: string; type: 'bank' | 'accountant' | 'user' | 'community'; email: string; referral_code: string;
  commission_type: 'percentage' | 'flat'; commission_value: number; is_active: boolean; notes: string | null; created_at: string;
  click_count: number; signup_count: number; conversion_count: number; total_earned: number;
}
interface Commission {
  id: string; partner_id: string; partner_name: string; referral_code: string; period_start: string; period_end: string;
  mrr_amount: number; commission_amount: number; status: 'accrued' | 'paid' | 'voided'; paid_at: string | null; created_at: string;
}
interface RefEvent { id: string; partner_id: string; partner_name: string; referral_code: string; event_type: 'click' | 'signup' | 'trial_start' | 'converted' | 'churned'; user_id: string | null; created_at: string }

type Tab = 'partners' | 'activity' | 'commissions';
const PARTNER_TYPES: Partner['type'][] = ['bank', 'accountant', 'user', 'community'];
const EVENT_LABEL: Record<RefEvent['event_type'], string> = { click: 'Link click', signup: 'Sign-up', trial_start: 'Checkout started', converted: 'Became paying', churned: 'Cancelled' };

/** Phase 40.7 — referral partners, their activity and commissions owed. */
export function ReferralsClient() {
  const [tab, setTab] = React.useState<Tab>('partners');
  const partners = useApi<Partner[]>('referrals/partners');
  const p = partners.data ?? [];
  const loading = partners.loading && !partners.data;

  return (
    <Page>
      <PageTitle eyebrow="Growth" title="Referrals"
        description="Partners who send people to Tempo, what their links did, and the commission they have earned."
        actions={<Segmented label="Section" value={tab} onChange={setTab} options={[{ value: 'partners', label: 'Partners' }, { value: 'activity', label: 'Activity' }, { value: 'commissions', label: 'Commissions' }]} />} />
      <div className="flex flex-col gap-6">
        <StatGrid>
          <Stat label="Active partners" icon={<Handshake />} loading={loading} value={count(p.filter((x) => x.is_active).length)} note={`${count(p.length)} in total`} />
          <Stat label="Link clicks" icon={<Link2 />} loading={loading} value={count(p.reduce((a, x) => a + Number(x.click_count), 0))} />
          <Stat label="Sign-ups" icon={<Activity />} loading={loading} value={count(p.reduce((a, x) => a + Number(x.signup_count), 0))} note={`${count(p.reduce((a, x) => a + Number(x.conversion_count), 0))} became paying`} />
          <Stat label="Commission earned" icon={<Wallet />} loading={loading} value={dollars(p.reduce((a, x) => a + Number(x.total_earned), 0))} />
        </StatGrid>
        {tab === 'partners' ? <Partners q={partners} /> : tab === 'activity' ? <ActivityLog partners={p} /> : <Commissions partners={p} />}
      </div>
    </Page>
  );
}

function Partners({ q }: { q: ReturnType<typeof useApi<Partner[]>> }) {
  const confirm = useConfirm();
  const [editing, setEditing] = React.useState<Partner | 'new' | null>(null);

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
    { key: 'name', header: 'Partner', cell: (x) => <div className="min-w-0"><p className="truncate font-medium text-foreground">{x.name}</p><p className="truncate text-[12px] text-muted-foreground">{x.email}</p></div> },
    { key: 'code', header: 'Code', hideBelow: 'md', cell: (x) => <CopyText value={x.referral_code} /> },
    { key: 'type', header: 'Type', hideBelow: 'lg', cell: (x) => <Pill>{titleCase(x.type)}</Pill> },
    { key: 'rate', header: 'Commission', hideBelow: 'lg', cell: (x) => <span className="text-[13px] text-muted-foreground">{x.commission_type === 'percentage' ? `${Number(x.commission_value)}% of MRR` : `${dollars(x.commission_value)} flat`}</span> },
    { key: 'funnel', header: 'Clicks · sign-ups · paying', hideBelow: 'sm', cell: (x) => <span className="tabular-nums text-[13px]">{count(x.click_count)} · {count(x.signup_count)} · {count(x.conversion_count)}</span> },
    { key: 'earned', header: 'Earned', align: 'right', cell: (x) => dollars(x.total_earned) },
    { key: 'status', header: 'Status', cell: (x) => <Pill tone={x.is_active ? 'good' : 'neutral'} dot>{x.is_active ? 'Active' : 'Paused'}</Pill> },
    {
      key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right', width: '56px',
      cell: (x) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" aria-label={`Actions for ${x.name}`} onClick={(e) => e.stopPropagation()}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem onSelect={() => setEditing(x)}><Pencil className="h-4 w-4" />Edit</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void copyLink(x)}><Link2 className="h-4 w-4" />Copy dashboard link</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => sendLink(x)}><Send className="h-4 w-4" />Email dashboard link</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => toggle(x)}><Power className="h-4 w-4" />{x.is_active ? 'Pause' : 'Turn on'}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <Panel flush title="Partners" actions={<><RefreshButton onClick={q.reload} loading={q.loading} /><Button size="sm" onClick={() => setEditing('new')}><Plus className="h-4 w-4" />Add partner</Button></>}>
      <DataTable columns={columns} rows={q.data} rowKey={(x) => x.id} loading={q.loading} error={q.error} onRetry={q.reload} onRowClick={(x) => setEditing(x)}
        empty={<Empty icon={<Handshake />} title="No partners yet" description="Add a bank, accountant or community partner to give them a tracked link." />} />
      <PartnerEditor target={editing} onClose={() => setEditing(null)} onSaved={() => void q.reload()} />
    </Panel>
  );
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 50);

function PartnerEditor({ target, onClose, onSaved }: { target: Partner | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const editing = target && target !== 'new' ? target : null;
  const [f, setF] = React.useState({ name: '', type: 'user' as Partner['type'], email: '', referral_code: '', commission_type: 'percentage' as Partner['commission_type'], commission_value: '10', notes: '' });
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!target) return;
    setF(editing ? { name: editing.name, type: editing.type, email: editing.email, referral_code: editing.referral_code, commission_type: editing.commission_type, commission_value: String(editing.commission_value), notes: editing.notes ?? '' }
      : { name: '', type: 'user', email: '', referral_code: '', commission_type: 'percentage', commission_value: '10', notes: '' });
  }, [target, editing]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function save() {
    const value = parseFloat(f.commission_value);
    if (!f.name.trim() || !f.email.trim()) { toast.error('Name and email are required'); return; }
    if (Number.isNaN(value) || value < 0) { toast.error('Commission must be zero or more'); return; }
    setBusy(true);
    try {
      if (editing) await api(`referrals/partners/${editing.id}`, { method: 'PATCH', body: { email: f.email.trim(), commission_type: f.commission_type, commission_value: value, notes: f.notes.trim() } });
      else await apiPost('referrals/partners', { name: f.name.trim(), type: f.type, email: f.email.trim(), referral_code: f.referral_code.trim() || slug(f.name), commission_type: f.commission_type, commission_value: value, notes: f.notes.trim() || undefined });
      toast.success(editing ? 'Partner saved' : 'Partner added');
      onSaved();
      onClose();
    } catch (e) { toast.error('Could not save', { description: errMsg(e) }); }
    finally { setBusy(false); }
  }

  return (
    <Sheet open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right">
        <SheetHeader><SheetTitle>{editing ? `Edit ${editing.name}` : 'Add partner'}</SheetTitle><SheetDescription>{editing ? 'Name, type and code cannot change once links are out.' : 'The code becomes their link, for example gettempo.ca/?ref=code.'}</SheetDescription></SheetHeader>
        <SheetBody className="flex flex-col gap-4">
          <Field label="Name" required><input value={f.name} onChange={set('name')} disabled={!!editing} className={inputCls} /></Field>
          <Field label="Email" required><input type="email" value={f.email} onChange={set('email')} className={inputCls} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type"><select value={f.type} onChange={set('type')} disabled={!!editing} className={inputCls}>{PARTNER_TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</select></Field>
            <Field label="Referral code" hint={editing ? undefined : 'Leave blank to use the name'}><input value={f.referral_code} onChange={set('referral_code')} disabled={!!editing} placeholder={slug(f.name) || 'code'} className={`${inputCls} font-mono`} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Commission"><select value={f.commission_type} onChange={set('commission_type')} className={inputCls}><option value="percentage">Percent of MRR</option><option value="flat">Flat amount</option></select></Field>
            <Field label={f.commission_type === 'percentage' ? 'Percent' : 'Dollars'}><input type="number" min={0} step="0.01" value={f.commission_value} onChange={set('commission_value')} className={inputCls} /></Field>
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

function Commissions({ partners }: { partners: Partner[] }) {
  const confirm = useConfirm();
  const [partnerId, setPartnerId] = React.useState('');
  const [status, setStatus] = React.useState<'all' | Commission['status']>('accrued');
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [paidAt, setPaidAt] = React.useState(() => new Date().toISOString().slice(0, 10));
  const c = useApi<Commission[]>(withQuery('referrals/commissions', { partnerId }));
  const rows = (c.data ?? []).filter((x) => status === 'all' || x.status === status);
  const accrued = rows.filter((x) => x.status === 'accrued');
  const chosen = (c.data ?? []).filter((x) => picked.has(x.id));
  const chosenTotal = chosen.reduce((a, x) => a + Number(x.commission_amount), 0);

  React.useEffect(() => { setPicked(new Set()); }, [partnerId, status]);

  function bulk(next: 'paid' | 'voided', ids = Array.from(picked)) {
    const list = (c.data ?? []).filter((x) => ids.includes(x.id));
    const total = list.reduce((a, x) => a + Number(x.commission_amount), 0);
    confirm({
      title: next === 'paid' ? `Mark ${list.length} commission${list.length === 1 ? '' : 's'} as paid?` : `Void ${list.length} commission${list.length === 1 ? '' : 's'}?`,
      destructive: next === 'voided', typeToConfirm: list.length > 1 ? (next === 'paid' ? 'paid' : 'void') : undefined,
      confirmLabel: next === 'paid' ? 'Mark paid' : 'Void',
      description: next === 'paid' ? 'This records the payout only. Send the money from your bank first.' : 'Voided commissions are no longer owed. This cannot be undone here.',
      details: [
        { label: 'Partners', value: Array.from(new Set(list.map((x) => x.partner_name))).join(', ') },
        { label: 'Total', value: dollars(total) },
        ...(next === 'paid' ? [{ label: 'Paid on', value: date(paidAt) }] : []),
      ],
    }, async () => {
      try {
        await apiPost('referrals/commissions/bulk-update', { ids, status: next, paid_at: next === 'paid' ? paidAt : undefined });
        toast.success(next === 'paid' ? 'Marked as paid' : 'Voided');
        setPicked(new Set());
        await c.reload();
      } catch (e) { toast.error('Could not update', { description: errMsg(e) }); }
    });
  }

  const columns: Column<Commission>[] = [
    {
      key: 'pick', width: '44px',
      header: <input type="checkbox" aria-label="Select all owed" disabled={!accrued.length} checked={!!accrued.length && accrued.every((x) => picked.has(x.id))}
        onChange={(e) => setPicked(e.target.checked ? new Set(accrued.map((x) => x.id)) : new Set())} className="h-4 w-4 accent-[hsl(var(--primary))]" />,
      cell: (x) => x.status === 'accrued' ? <input type="checkbox" aria-label={`Select ${x.partner_name} ${date(x.period_start)}`} checked={picked.has(x.id)} onClick={(e) => e.stopPropagation()}
        onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(x.id); else n.delete(x.id); return n; })} className="h-4 w-4 accent-[hsl(var(--primary))]" /> : null,
    },
    { key: 'partner', header: 'Partner', cell: (x) => <div className="min-w-0"><p className="truncate font-medium text-foreground">{x.partner_name}</p><p className="font-mono text-[12px] text-muted-foreground">{x.referral_code}</p></div> },
    { key: 'period', header: 'Period', hideBelow: 'md', cell: (x) => <span className="text-[13px] text-muted-foreground">{date(x.period_start)} to {date(x.period_end)}</span> },
    { key: 'mrr', header: 'MRR', align: 'right', hideBelow: 'lg', cell: (x) => dollars(x.mrr_amount) },
    { key: 'amount', header: 'Commission', align: 'right', cell: (x) => <span className="font-medium">{dollars(x.commission_amount)}</span> },
    { key: 'status', header: 'Status', cell: (x) => <span className="flex flex-col items-start gap-0.5"><Pill tone={x.status === 'paid' ? 'good' : x.status === 'voided' ? 'neutral' : 'warn'}>{x.status === 'accrued' ? 'Owed' : titleCase(x.status)}</Pill>{x.paid_at ? <span className="text-[11px] text-muted-foreground">{date(x.paid_at)}</span> : null}</span> },
    { key: 'void', header: <span className="sr-only">Void</span>, align: 'right', width: '56px', cell: (x) => x.status === 'accrued' ? <Button variant="ghost" size="sm" aria-label="Void" className="text-muted-foreground hover:text-danger" onClick={(e) => { e.stopPropagation(); bulk('voided', [x.id]); }}><Ban className="h-4 w-4" /></Button> : null },
  ];

  return (
    <Panel flush>
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <Segmented label="Status" value={status} onChange={setStatus} options={[{ value: 'accrued', label: 'Owed' }, { value: 'paid', label: 'Paid' }, { value: 'voided', label: 'Voided' }, { value: 'all', label: 'All' }]} />
        <div className="flex gap-2"><SelectField label="Partner" value={partnerId} onChange={setPartnerId} options={[{ value: '', label: 'All partners' }, ...partners.map((x) => ({ value: x.id, label: x.name }))]} /><RefreshButton onClick={c.reload} loading={c.loading} /></div>
      </div>
      {picked.size ? (
        <div className="flex flex-col gap-3 border-b border-border bg-primary-light/50 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] font-medium text-foreground">{picked.size} selected · {dollars(chosenTotal)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-[13px] text-muted-foreground">Paid on<input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className={`${inputCls} h-9 w-40`} /></label>
            <Button size="sm" onClick={() => bulk('paid')}><CheckCheck className="h-4 w-4" />Mark paid</Button>
            <Button size="sm" variant="outline" className="text-danger hover:text-danger" onClick={() => bulk('voided')}><Ban className="h-4 w-4" />Void</Button>
          </div>
        </div>
      ) : null}
      <DataTable columns={columns} rows={c.data ? rows : undefined} rowKey={(x) => x.id} loading={c.loading} error={c.error} onRetry={c.reload}
        empty={<Empty icon={<Wallet />} title={status === 'accrued' ? 'Nothing owed' : 'No commissions'} description="Commissions build up each month a referred business pays." />} />
    </Panel>
  );
}
