'use client';

import * as React from 'react';
import { Calendar, Check, Eye, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@tempo/ui/dialog';
import { cn } from '@tempo/ui/utils';
import { api, apiPost } from '@/lib/api';
import { count } from '@/lib/format';
import { useConfirm } from '@/components/confirm';
import { Field, SearchInput, inputCls } from '@/components/kit';
import { type EmailTemplate, type Lead, type SegmentInfo, EmailPreview, errMsg, leadVars, usePreview } from '../shared';

type Step = 'audience' | 'template' | 'people' | 'variables' | 'review';
const LEAD_SEGMENTS: Record<string, Lead['type']> = { partnership_leads: 'partnership', cold_leads: 'cold' };
const STEP_LABEL: Record<Step, string> = { audience: 'Audience', template: 'Template', people: 'People', variables: 'Details', review: 'Review' };

/**
 * Phase 40.7 — new-campaign wizard (ported from the Phase 25 Command Center).
 * Lead segments let the admin pick people and fill variables from each lead;
 * other segments get one set of values for everyone.
 */
export function CampaignWizard({
  open, onOpenChange, templates, segments, segmentsLoading, onCreated,
}: { open: boolean; onOpenChange: (o: boolean) => void; templates: EmailTemplate[]; segments: SegmentInfo[]; segmentsLoading: boolean; onCreated: () => void }) {
  const confirm = useConfirm();
  const preview = usePreview();
  const [i, setI] = React.useState(0);
  const [segKey, setSegKey] = React.useState('');
  const [tplId, setTplId] = React.useState('');
  const [leads, setLeads] = React.useState<Lead[] | null>(null);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [search, setSearch] = React.useState('');
  const [vals, setVals] = React.useState<Record<string, string>>({});
  const [name, setName] = React.useState('');
  const [when, setWhen] = React.useState<'now' | 'later'>('now');
  const [day, setDay] = React.useState('');
  const [time, setTime] = React.useState('09:00');
  const [recurrence, setRecurrence] = React.useState<'none' | 'weekly' | 'monthly'>('none');
  const [subjectB, setSubjectB] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const seg = segments.find((s) => s.key === segKey);
  const tpl = templates.find((t) => t.id === tplId);
  const leadType = LEAD_SEGMENTS[segKey] ?? null;
  const steps: Step[] = ['audience', 'template', ...(leadType ? ['people' as Step] : tpl?.variables?.length ? ['variables' as Step] : []), 'review'];
  const step = steps[Math.min(i, steps.length - 1)];
  const chosen = (leads ?? []).filter((l) => picked.has(l.id));
  const recipients = leadType ? chosen.length : seg?.count ?? 0;

  React.useEffect(() => { setLeads(null); setPicked(new Set()); setSearch(''); }, [segKey]);
  React.useEffect(() => { setVals({}); }, [tplId]);
  React.useEffect(() => {
    if (step !== 'people' || leads || !leadType) return;
    api<Lead[]>('admin/leads').then((d) => {
      const f = (d ?? []).filter((l) => l.type === leadType && l.status !== 'converted');
      setLeads(f);
      setPicked(new Set(f.map((l) => l.id)));
    }).catch((e) => { setLeads([]); toast.error('Could not load leads', { description: errMsg(e) }); });
  }, [step, leads, leadType]);

  function reset() {
    setI(0); setSegKey(''); setTplId(''); setLeads(null); setPicked(new Set()); setSearch(''); setVals({});
    setName(''); setWhen('now'); setDay(''); setTime('09:00'); setRecurrence('none'); setSubjectB('');
  }
  function close() { onOpenChange(false); reset(); }

  async function showPreview() {
    if (!tpl) return;
    try {
      const r = await apiPost<{ subject: string; html: string; text: string }>(`admin/templates/${tpl.id}/preview`, { vars: leadType && chosen[0] ? leadVars(chosen[0], tpl.variables) : vals });
      preview.show(r.subject, r.html, undefined, r.text);
    } catch (e) { toast.error('Preview failed', { description: errMsg(e) }); }
  }

  function payload() {
    const p: Record<string, unknown> = { name: name.trim(), template_id: tplId, segment_key: segKey };
    if (when === 'later' && day) p.scheduled_at = new Date(`${day}T${time}`).toISOString();
    if (recurrence !== 'none') p.recurrence = recurrence;
    if (subjectB.trim()) p.subject_b = subjectB.trim();
    if (leadType) {
      p.recipient_variables = Object.fromEntries(chosen.map((l) => [l.email, leadVars(l, tpl?.variables ?? [])]));
      p.recipient_filter = chosen.map((l) => l.email);
    } else if (Object.keys(vals).length) p.template_variables = vals;
    return p;
  }

  async function create(andSend: boolean) {
    if (!name.trim()) { toast.error('Give the campaign a name'); return; }
    if (when === 'later' && !day) { toast.error('Pick a date to send'); return; }
    // 1) Save as a draft. 2) Ask the server who it would go to right now. 3) Confirm (type the count for large sends). 4) Send or schedule.
    setBusy(true);
    let c: { id: string };
    let pre: { count: number; needs_confirmation: boolean };
    try {
      c = await apiPost<{ id: string }>('admin/campaigns', payload());
      if (!andSend) { toast.success('Draft saved'); onCreated(); close(); return; }
      pre = await api<{ count: number; needs_confirmation: boolean }>(`admin/campaigns/${c.id}/preflight`);
    } catch (e) { toast.error('Could not create the campaign', { description: errMsg(e) }); return; }
    finally { setBusy(false); }
    onCreated();
    const later = when === 'later' || recurrence !== 'none';
    const word = pre.needs_confirmation ? String(pre.count) : 'send';
    confirm({
      title: later ? 'Schedule this campaign?' : 'Send this campaign now?',
      typeToConfirm: word, confirmLabel: later ? 'Schedule' : 'Send emails',
      description: `${later ? 'It sends on its own unless you cancel it.' : 'Emails go out right away and cannot be recalled.'} Only people with consent get it; nobody gets the same campaign twice.${pre.needs_confirmation ? ` This is a large send: type ${pre.count} to confirm.` : ''} If you stop here it stays as a draft.`,
      details: [
        { label: 'Audience', value: seg?.label ?? segKey },
        { label: 'Recipients now', value: count(pre.count) },
        { label: 'Template', value: <span className="font-mono text-[12px]">{tpl?.name}</span> },
        ...(subjectB.trim() ? [{ label: 'Subject test', value: 'A/B on 20%, winner after 4 hours' }] : []),
        ...(recurrence !== 'none' ? [{ label: 'Repeats', value: recurrence === 'weekly' ? 'Every week (new people only)' : 'Every month (new people only)' }] : []),
        ...(when === 'later' ? [{ label: 'First send', value: new Date(`${day}T${time}`).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' }) }] : []),
      ],
    }, async () => {
      try {
        await apiPost(`admin/campaigns/${c.id}/send`, { confirm: pre.count });
        toast.success(later ? 'Campaign scheduled' : 'Campaign is sending');
        onCreated();
        close();
      } catch (e) { toast.error('Could not send', { description: errMsg(e) }); }
    });
  }

  const nextOk = step === 'audience' ? !!segKey : step === 'template' ? !!tplId : step === 'people' ? picked.size > 0 : true;
  const shown = (leads ?? []).filter((l) => !search || `${l.first_name} ${l.last_name} ${l.email} ${l.company ?? ''}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) close(); }}>
      <DialogContent className="flex max-h-[92dvh] max-w-2xl flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border px-6 py-4 text-left">
          <DialogTitle>New campaign</DialogTitle>
          <DialogDescription>Step {i + 1} of {steps.length}: {STEP_LABEL[step]}</DialogDescription>
          <ol className="mt-3 flex gap-1.5" aria-hidden="true">
            {steps.map((s, n) => <li key={s} className={cn('h-1 flex-1 rounded-full', n <= i ? 'bg-primary' : 'bg-muted')} />)}
          </ol>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {step === 'audience' ? (
            segmentsLoading && !segments.length ? <div className="flex flex-col gap-2">{[0, 1, 2, 3].map((n) => <div key={n} className="skeleton h-14" />)}</div> : (
              <div role="radiogroup" aria-label="Audience" className="grid gap-2 sm:grid-cols-2">
                {segments.map((s) => (
                  <Choice key={s.key} on={segKey === s.key} onClick={() => setSegKey(s.key)} title={s.label} sub={s.description}
                    badge={<span className={cn('text-[12px] tabular-nums', s.count ? 'text-foreground' : 'text-muted-foreground')}>{count(s.count)}</span>} />
                ))}
              </div>
            )
          ) : null}

          {step === 'template' ? (
            templates.filter((t) => t.is_active && !t.needs_approval && !t.archived_at).length === 0 ? <p className="text-sm text-muted-foreground">No templates are turned on. Add or turn one on first.</p> : (
              <div role="radiogroup" aria-label="Template" className="flex flex-col gap-2">
                {templates.filter((t) => t.is_active && !t.needs_approval && !t.archived_at).map((t) => (
                  <Choice key={t.id} on={tplId === t.id} onClick={() => setTplId(t.id)} title={<span className="font-mono">{t.name}</span>} sub={t.subject} />
                ))}
              </div>
            )
          ) : null}

          {step === 'people' ? (
            <div className="flex flex-col gap-3">
              <p className="text-[13px] text-muted-foreground">Variables are filled in from each lead. People with an empty value are flagged so you can fix the lead first.</p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <SearchInput value={search} onChange={setSearch} placeholder="Name, email or organisation" />
                <div className="flex items-center gap-3 text-[13px]">
                  <span className="text-muted-foreground">{picked.size} of {leads?.length ?? 0}</span>
                  <button type="button" className="text-primary hover:underline" onClick={() => setPicked(new Set((leads ?? []).map((l) => l.id)))}>All</button>
                  <button type="button" className="text-muted-foreground hover:underline" onClick={() => setPicked(new Set())}>None</button>
                </div>
              </div>
              {!leads ? <div className="skeleton h-32" /> : leads.length === 0 ? <p className="rounded-lg border border-border bg-muted/40 p-6 text-center text-[13px] text-muted-foreground">No {leadType} leads yet. Add them on the Leads page.</p> : (
                <ul className="flex flex-col gap-2">
                  {shown.map((l) => {
                    const on = picked.has(l.id);
                    const v = tpl ? leadVars(l, tpl.variables) : {};
                    const gaps = Object.values(v).some((x) => !x);
                    return (
                      <li key={l.id}>
                        <label className={cn('flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 transition-colors', on ? 'border-primary bg-primary-light/60' : 'border-border hover:border-primary/40')}>
                          <input type="checkbox" checked={on} className="mt-1 h-4 w-4 accent-[hsl(var(--primary))]"
                            onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(l.id); else n.delete(l.id); return n; })} />
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-2 text-sm font-medium text-foreground">{l.first_name} {l.last_name}{gaps && on ? <span className="rounded-full bg-warning-light px-1.5 text-[11px] text-warning">missing values</span> : null}</p>
                            <p className="truncate text-[12px] text-muted-foreground">{l.company ? `${l.company} · ` : ''}{l.email}</p>
                            {on && Object.keys(v).length ? (
                              <dl className="mt-2 grid gap-1 border-t border-border/60 pt-2 text-[12px]">
                                {Object.entries(v).map(([k, x]) => (
                                  <div key={k} className="flex gap-2"><dt className="min-w-[130px] font-mono text-muted-foreground">{`{{${k}}}`}</dt><dd className={x ? 'truncate text-foreground' : 'italic text-warning'}>{x || 'empty'}</dd></div>
                                ))}
                              </dl>
                            ) : null}
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : null}

          {step === 'variables' && tpl ? (
            <div className="flex flex-col gap-4">
              <p className="text-[13px] text-muted-foreground">These values go into every email in this campaign.</p>
              {tpl.variables.map((v) => (
                <Field key={v} label={`{{${v}}}`}>
                  <input value={vals[v] ?? ''} onChange={(e) => setVals((p) => ({ ...p, [v]: e.target.value }))} placeholder={v.replace(/_/g, ' ')} className={inputCls} />
                </Field>
              ))}
            </div>
          ) : null}

          {step === 'review' ? (
            <div className="flex flex-col gap-5">
              <Field label="Campaign name" required><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Spring partner outreach" className={inputCls} /></Field>
              <dl className="divide-y divide-border rounded-lg border border-border bg-muted/40 text-sm">
                <Row k="Audience" v={seg?.label ?? segKey} />
                <Row k="Template" v={<span className="font-mono text-[12px]">{tpl?.name}</span>} />
                <Row k="Recipients" v={count(recipients)} />
              </dl>
              <Button variant="outline" size="sm" className="self-start" onClick={() => void showPreview()}>
                <Eye className="h-3.5 w-3.5" />Preview email{leadType && chosen[0] ? ` (as ${chosen[0].first_name})` : ''}
              </Button>
              <div className="flex flex-col gap-3">
                <p className="text-[13px] font-medium text-foreground">When to send</p>
                <div className="grid grid-cols-2 gap-2">
                  {(['now', 'later'] as const).map((w) => (
                    <button key={w} type="button" onClick={() => setWhen(w)} aria-pressed={when === w}
                      className={cn('h-10 rounded-lg border text-sm font-medium transition-colors', when === w ? 'border-primary bg-primary-light text-primary' : 'border-border text-muted-foreground hover:border-primary/40')}>
                      {w === 'now' ? 'Right away' : 'Schedule'}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Repeat" hint="Each run goes only to people who have not had it.">
                    <select value={recurrence} onChange={(e) => setRecurrence(e.target.value as typeof recurrence)} className={inputCls}>
                      <option value="none">Once</option><option value="weekly">Every week</option><option value="monthly">Every month</option>
                    </select>
                  </Field>
                  <Field label="Subject B (optional)" hint="Tests on 20%, then sends the winner.">
                    <input value={subjectB} onChange={(e) => setSubjectB(e.target.value)} placeholder={tpl?.subject} className={inputCls} />
                  </Field>
                </div>
                {when === 'later' ? (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Date"><input type="date" value={day} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDay(e.target.value)} className={inputCls} /></Field>
                    <Field label="Time"><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} /></Field>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex-row justify-between gap-2 border-t border-border px-6 py-4 sm:justify-between">
          <Button variant="outline" onClick={() => (i === 0 ? close() : setI(i - 1))} disabled={busy}>{i === 0 ? 'Cancel' : 'Back'}</Button>
          {step !== 'review' ? (
            <Button disabled={!nextOk} onClick={() => setI(i + 1)}>Next</Button>
          ) : (
            <div className="flex gap-2">
              <Button variant="outline" disabled={busy} onClick={() => void create(false)}>Save draft</Button>
              <Button disabled={busy} onClick={() => void create(true)}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : when === 'later' ? <Calendar className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                {when === 'later' ? 'Schedule' : 'Send'}
              </Button>
            </div>
          )}
        </DialogFooter>
        <EmailPreview open={preview.state.open} onOpenChange={preview.setOpen} subject={preview.state.subject} html={preview.state.html} text={preview.state.text} />
      </DialogContent>
    </Dialog>
  );
}

function Choice({ on, onClick, title, sub, badge }: { on: boolean; onClick: () => void; title: React.ReactNode; sub?: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick}
      className={cn('flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left transition-colors', on ? 'border-primary bg-primary-light/60' : 'border-border hover:border-primary/40 hover:bg-accent/40')}>
      <span className={cn('mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border', on ? 'border-primary bg-primary text-primary-foreground' : 'border-input')}>
        {on ? <Check className="h-3 w-3" /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        {sub ? <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{sub}</span> : null}
      </span>
      {badge}
    </button>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-4 px-3.5 py-2.5"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium text-foreground">{v}</dd></div>;
}
