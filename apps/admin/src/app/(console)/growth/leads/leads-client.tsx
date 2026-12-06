'use client';

import * as React from 'react';
import { ExternalLink, Loader2, MoreHorizontal, Pencil, Plus, Search, Sparkles, Trash2, Upload, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@tempo/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@tempo/ui/dropdown-menu';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@tempo/ui/sheet';
import { api, apiDelete, apiPost, useApi, withQuery } from '@/lib/api';
import { ago, count, date, titleCase } from '@/lib/format';
import { useConfirm } from '@/components/confirm';
import {
  type Column, DataTable, Empty, Field, KeyValues, Page, PageTitle, Panel, Pill, RefreshButton, SearchInput, Segmented, SelectField, inputCls, textareaCls,
} from '@/components/kit';
import { type Lead, type LeadSources, type LeadStatus, type LeadType, LEAD_STATUSES, LEAD_TYPES, LeadStatusPill, ScorePill, errMsg, pct } from '../shared';

const SOURCE: Record<string, string> = { marketing_form: 'Website form', manual: 'Added by hand', csv_import: 'CSV import', webhook: 'Inbound webhook', hubspot: 'HubSpot', apollo: 'Apollo', direct: 'Direct sign-up', unknown: 'Unknown' };
const sourceLabel = (s: string) => SOURCE[s] ?? SOURCE[s.split(':')[0]] ?? s;

/** Phase 40.7 — leads with enrichment scores, CSV import and re-enrichment. */
export function LeadsClient() {
  const confirm = useConfirm();
  const [status, setStatus] = React.useState<LeadStatus | ''>('');
  const [type, setType] = React.useState<LeadType | ''>('');
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<Lead | 'new' | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);
  const [apolloOpen, setApolloOpen] = React.useState(false);
  const sources = useApi<LeadSources>('admin/integrations/sources');
  const nameOf = (id: string | null | undefined) => { const r = list.data?.find((x) => x.id === id); return r ? r.company || r.email : null; };
  const list = useApi<Lead[]>(withQuery('admin/leads', { status }));

  const rows = React.useMemo(() => (list.data ?? [])
    .filter((l) => (!type || l.type === type) && (!q || `${l.first_name} ${l.last_name} ${l.email} ${l.company ?? ''}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || +new Date(b.created_at) - +new Date(a.created_at)), [list.data, type, q]);

  async function reenrich(l: Lead) {
    try {
      const r = await apiPost<{ success?: boolean; status?: string }>(`admin/leads/${l.id}/enrich`);
      if (r?.success === false) { toast.error('Enrichment did not start', { description: `${r.status ?? 'Unknown reason'}. Check LEAD_ENRICHMENT_ENABLED on the API.` }); return; }
      list.setData((d) => (d ?? []).map((x) => (x.id === l.id ? { ...x, enrichment_status: 'pending', enrichment_error: null, score: null } : x)));
      toast.success('Enrichment started', { description: 'The score updates in about a minute.' });
      setTimeout(() => { void list.reload(); }, 12_000);
    } catch (e) { toast.error('Could not start enrichment', { description: errMsg(e) }); }
  }

  function remove(l: Lead) {
    confirm({ title: `Remove ${l.first_name} ${l.last_name}?`, destructive: true, confirmLabel: 'Remove lead', description: 'The lead is hidden from lists and campaigns.' }, async () => {
      try {
        await apiDelete(`admin/leads/${l.id}`);
        list.setData((d) => (d ?? []).filter((x) => x.id !== l.id));
        toast.success('Lead removed');
      } catch (e) { toast.error('Could not remove', { description: errMsg(e) }); }
    });
  }

  const columns: Column<Lead>[] = [
    {
      key: 'name', header: 'Lead',
      cell: (l) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{l.first_name} {l.last_name}</p>
          <p className="max-w-[280px] truncate text-[12px] text-muted-foreground">{l.email}</p>
          {l.related_lead_id ? <p className="text-[11px] text-info">Same company as {nameOf(l.related_lead_id) ?? 'another lead'}</p> : null}
          {l.type === 'cold' && l.role_relevant === false ? <p className="text-[11px] text-warning">Role not relevant: never emailed</p> : null}
        </div>
      ),
    },
    { key: 'company', header: 'Organisation', hideBelow: 'md', cell: (l) => <span className="text-[13px] text-muted-foreground">{l.company || l.enriched_company || '—'}</span> },
    {
      key: 'score', header: 'Score',
      cell: (l) => l.enrichment_status === 'pending' ? <span className="inline-flex items-center gap-1 text-[12px] text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />Scoring</span> : <ScorePill score={l.score} />,
    },
    { key: 'type', header: 'Type', hideBelow: 'lg', cell: (l) => <Pill>{titleCase(l.type)}</Pill> },
    { key: 'status', header: 'Status', cell: (l) => <LeadStatusPill status={l.status} /> },
    { key: 'added', header: 'Added', hideBelow: 'xl', cell: (l) => <span className="text-muted-foreground">{ago(l.created_at)}</span> },
    {
      key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right', width: '56px',
      cell: (l) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" aria-label={`Actions for ${l.email}`} onClick={(e) => e.stopPropagation()}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem onSelect={() => setEditing(l)}><Pencil className="h-4 w-4" />Edit</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void reenrich(l)}><Sparkles className="h-4 w-4" />Enrich again</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-danger focus:text-danger" onSelect={() => remove(l)}><Trash2 className="h-4 w-4" />Remove</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <Page>
      <PageTitle eyebrow="Growth" title="Leads"
        description="People who asked about Tempo, plus cold and partnership contacts. Highest scores first. Open a lead for its enrichment details."
        actions={<>
          <RefreshButton onClick={list.reload} loading={list.loading} />
          <Button variant="outline" onClick={() => setApolloOpen(true)}><Search className="h-4 w-4" />Find cold leads</Button>
          <Button variant="outline" onClick={() => setImportOpen(true)}><Upload className="h-4 w-4" />Import CSV</Button>
          <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" />Add lead</Button>
        </>} />
      <SourcesPanel data={sources.data} />
      <Panel flush>
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <Segmented label="Status" value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, ...LEAD_STATUSES.map((s) => ({ value: s, label: titleCase(s) }))]} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <SelectField label="Type" value={type} onChange={(v) => setType(v as LeadType | '')} options={[{ value: '', label: 'All types' }, ...LEAD_TYPES.map((t) => ({ value: t, label: titleCase(t) }))]} />
            <SearchInput value={q} onChange={setQ} placeholder="Name, email or organisation" />
          </div>
        </div>
        <DataTable columns={columns} rows={list.data ? rows : undefined} rowKey={(l) => l.id} loading={list.loading} error={list.error} onRetry={list.reload}
          onRowClick={(l) => setOpen((o) => (o === l.id ? null : l.id))}
          expanded={(l) => (open === l.id ? <LeadDetails lead={l} onEnrich={() => void reenrich(l)} /> : null)}
          empty={<Empty icon={<Users />} title="No leads match" description="Website form leads appear here on their own. You can also add or import them." />} />
        {list.data ? <p className="border-t border-border px-5 py-3 text-[12px] text-muted-foreground">{count(rows.length)} of {count(list.data.length)} leads</p> : null}
      </Panel>
      <LeadEditor target={editing} onClose={() => setEditing(null)} onSaved={() => void list.reload()} />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} onDone={() => void list.reload()} />
      <ApolloDialog open={apolloOpen} onOpenChange={setApolloOpen} onDone={() => { void list.reload(); void sources.reload(); }} />
    </Page>
  );
}

function LeadDetails({ lead: l, onEnrich }: { lead: Lead; onEnrich: () => void }) {
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13px]">
          <span className="font-medium text-foreground">Enrichment</span>
          {l.enrichment_status ? <Pill tone={l.enrichment_status === 'complete' ? 'good' : l.enrichment_status === 'failed' ? 'bad' : l.enrichment_status === 'pending' ? 'info' : 'neutral'}>{l.enrichment_status}</Pill> : <Pill>Not run</Pill>}
          {l.enriched_at ? <span className="text-muted-foreground">{date(l.enriched_at)}</span> : null}
        </div>
        <Button variant="outline" size="sm" onClick={onEnrich}><Sparkles className="h-3.5 w-3.5" />Enrich again</Button>
      </div>
      {l.recommended_action ? <p className="rounded-md bg-primary-light px-3 py-2 text-[13px] font-medium text-primary">{l.recommended_action}</p> : null}
      {l.score_reason ? <p className="text-[13px] text-foreground">{l.score_reason}</p> : null}
      {l.enrichment_error ? <p className="text-[13px] text-danger">{l.enrichment_error}</p> : null}
      <KeyValues columns={3} items={[
        { label: 'Title', value: l.enriched_title ?? '—' },
        { label: 'Company size', value: l.enriched_size ?? '—' },
        { label: 'Location', value: l.enriched_location ?? '—' },
        { label: 'Intent', value: titleCase(l.intent) },
        { label: 'Urgency', value: titleCase(l.urgency) },
        { label: 'LinkedIn', value: l.enriched_linkedin ? <a href={l.enriched_linkedin} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Profile<ExternalLink className="h-3 w-3" /></a> : '—' },
        { label: 'Source', value: l.source ? sourceLabel(l.source) : '—' },
        { label: 'UTM', value: [l.utm_source, l.utm_medium, l.utm_campaign].filter(Boolean).join(' / ') || '—' },
        { label: 'Phone', value: l.phone || '—' },
        { label: 'Notes', value: l.notes || '—' },
      ]} />
    </div>
  );
}

interface LeadForm { first_name: string; last_name: string; email: string; company: string; phone: string; notes: string; status: LeadStatus; type: LeadType }
const EMPTY: LeadForm = { first_name: '', last_name: '', email: '', company: '', phone: '', notes: '', status: 'new', type: 'inbound' };

function LeadEditor({ target, onClose, onSaved }: { target: Lead | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const editing = target && target !== 'new' ? target : null;
  const [f, setF] = React.useState<LeadForm>(EMPTY);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (!target) return;
    setF(editing ? { first_name: editing.first_name, last_name: editing.last_name, email: editing.email, company: editing.company ?? '', phone: editing.phone ?? '', notes: editing.notes ?? '', status: editing.status, type: editing.type } : EMPTY);
  }, [target, editing]);
  const set = (k: keyof LeadForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function save() {
    if (!f.first_name.trim() || !f.last_name.trim() || !f.email.trim()) { toast.error('First name, last name and email are required'); return; }
    setSaving(true);
    try {
      if (editing) {
        const { email: _email, ...rest } = f;
        void _email;
        await api(`admin/leads/${editing.id}`, { method: 'PATCH', body: rest });
      } else await apiPost('admin/leads', { ...f, email: f.email.trim() });
      toast.success(editing ? 'Lead saved' : 'Lead added');
      onSaved();
      onClose();
    } catch (e) { toast.error('Could not save', { description: errMsg(e) }); }
    finally { setSaving(false); }
  }

  return (
    <Sheet open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{editing ? 'Edit lead' : 'Add lead'}</SheetTitle>
          <SheetDescription>{editing ? 'The email address cannot change.' : 'New leads are enriched and scored on their own if enrichment is on.'}</SheetDescription>
        </SheetHeader>
        <SheetBody className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" required><input value={f.first_name} onChange={set('first_name')} className={inputCls} /></Field>
            <Field label="Last name" required><input value={f.last_name} onChange={set('last_name')} className={inputCls} /></Field>
          </div>
          <Field label="Email" required><input type="email" value={f.email} onChange={set('email')} disabled={!!editing} className={inputCls} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Organisation"><input value={f.company} onChange={set('company')} className={inputCls} /></Field>
            <Field label="Phone"><input value={f.phone} onChange={set('phone')} className={inputCls} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type"><select value={f.type} onChange={set('type')} className={inputCls}>{LEAD_TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</select></Field>
            <Field label="Status"><select value={f.status} onChange={set('status')} className={inputCls}>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</select></Field>
          </div>
          <Field label="Notes"><textarea value={f.notes} onChange={set('notes')} rows={4} className={textareaCls} /></Field>
        </SheetBody>
        <SheetFooter className="flex-row justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{editing ? 'Save' : 'Add lead'}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** Minimal CSV reader that handles quoted fields with commas. */
function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
  if (lines.length < 2) return [];
  const split = (line: string) => {
    const out: string[] = []; let cur = ''; let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted; }
      else if (c === ',' && !quoted) { out.push(cur.trim()); cur = ''; }
      else cur += c;
    }
    out.push(cur.trim());
    return out;
  };
  const head = split(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  return lines.slice(1).map((l) => { const v = split(l); return Object.fromEntries(head.map((h, i) => [h, v[i] ?? ''])); }).filter((r) => r.email);
}

function ImportDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const confirm = useConfirm();
  const [text, setText] = React.useState('');
  const rows = React.useMemo(() => parseCsv(text), [text]);

  function go() {
    confirm({ title: `Import ${rows.length} leads?`, description: 'Existing leads with the same email are updated, the rest are added.', confirmLabel: 'Import', details: [{ label: 'Rows with an email', value: count(rows.length) }] }, async () => {
      try {
        const r = await apiPost<{ imported: number; updated: number }>('admin/leads/import', { rows });
        toast.success(`${r.imported} added, ${r.updated} updated`);
        setText('');
        onOpenChange(false);
        onDone();
      } catch (e) { toast.error('Import failed', { description: errMsg(e) }); }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Import leads from CSV</DialogTitle>
          <DialogDescription>First row is the header. Needs <code className="font-mono">first_name, last_name, email</code>. Optional: <code className="font-mono">company, phone, title, type, notes</code>.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px] font-medium text-foreground hover:bg-accent">
            <Upload className="h-4 w-4" />Choose a file
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setText(await file.text()); e.target.value = ''; }} />
          </label>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} spellCheck={false} placeholder={'first_name,last_name,email,company\nSam,Lee,sam@example.ca,Example Co'} className={`${textareaCls} font-mono text-[12px]`} />
          <p className="text-[12px] text-muted-foreground">{rows.length ? `${rows.length} rows ready.` : 'Paste CSV or choose a file.'}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!rows.length} onClick={go}><Upload className="h-4 w-4" />Import</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Phase 40.9 C — leads, conversions and monthly revenue by first-touch source. */
function SourcesPanel({ data }: { data: LeadSources | null }) {
  if (!data || (!data.leads.length && !data.revenue.length)) return null;
  const money = (c: number) => (c / 100).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
  const rev = new Map(data.revenue.map((r) => [r.source, r]));
  const names = [...new Set([...data.leads.map((l) => l.source), ...data.revenue.map((r) => r.source)])];
  return (
    <Panel className="mb-6" title="Where customers come from" description="First touch for each person. Revenue is monthly, from paying customers." flush>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px] tabular-nums">
          <thead><tr className="text-left text-[12px] text-muted-foreground"><th className="px-5 py-2 font-medium">Source</th><th className="px-2 font-medium">Leads</th><th className="px-2 font-medium">Last 30 days</th><th className="px-2 font-medium">Converted</th><th className="px-2 font-medium">Customers</th><th className="px-2 pr-5 text-right font-medium">Monthly revenue</th></tr></thead>
          <tbody>
            {names.map((n) => {
              const l = data.leads.find((x) => x.source === n);
              const r = rev.get(n);
              return (
                <tr key={n} className="border-t border-border">
                  <td className="px-5 py-2 text-foreground">{sourceLabel(n)}</td>
                  <td className="px-2">{l?.leads ?? 0}</td><td className="px-2">{l?.last_30_days ?? 0}</td>
                  <td className="px-2">{l ? `${l.converted} (${pct(l.converted, l.leads)})` : '—'}</td>
                  <td className="px-2">{r?.customers ?? 0}</td><td className="px-2 pr-5 text-right">{money(r?.mrr_cents ?? 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** Phase 40.9 C — small Apollo cold import, CASL-limited (relevant roles, 25 max, cold daily cap). */
function ApolloDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [locations, setLocations] = React.useState('Ontario, Canada');
  const [limit, setLimit] = React.useState(10);
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ found: number; imported: number; skipped: number; reasons: Record<string, number> } | null>(null);
  React.useEffect(() => { if (open) setResult(null); }, [open]);

  async function run() {
    setBusy(true);
    try {
      const r = await apiPost<{ found: number; imported: number; skipped: number; reasons: Record<string, number> }>('admin/integrations/apollo/import', {
        locations: locations.split(';').map((s) => s.trim()).filter(Boolean), limit,
      });
      setResult(r);
      onDone();
    } catch (e) { toast.error('Apollo import failed', { description: errMsg(e) }); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Find cold leads in Apollo</DialogTitle>
          <DialogDescription>Small businesses (1 to 50 people) in the roles set on the Integrations page. Each revealed email uses Apollo credits. Cold leads get one short intro at most, within the cold daily cap, and never join consented-contact journeys.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Locations" hint="Separate several with ;"><input value={locations} onChange={(e) => setLocations(e.target.value)} className={inputCls} /></Field>
          <Field label="How many (25 max)"><input type="number" min={1} max={25} value={limit} onChange={(e) => setLimit(Math.min(25, Math.max(1, Number(e.target.value) || 1)))} className={inputCls} /></Field>
          {result ? (
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-[13px]">
              <p className="font-medium text-foreground">{result.imported} imported of {result.found} found</p>
              {Object.entries(result.reasons).map(([k, v]) => <p key={k} className="text-muted-foreground">{v} skipped: {k}</p>)}
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={run} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}Find and import</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
