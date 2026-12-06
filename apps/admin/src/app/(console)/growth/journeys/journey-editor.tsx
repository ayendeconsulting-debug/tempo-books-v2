'use client';

import * as React from 'react';
import { ArrowDown, ArrowUp, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@tempo/ui/sheet';
import { apiPatch, apiPost, useApi } from '@/lib/api';
import { Field, inputCls, textareaCls } from '@/components/kit';
import {
  type ConditionKind, type EmailTemplate, type Goto, type GrowthCatalog, type Journey, type JourneyKind, type JourneyStep,
  KIND_LABELS, LEAD_STATUSES, errMsg,
} from '../shared';

const newId = () => Math.random().toString(36).slice(2, 8);
type Unit = 'minutes' | 'hours' | 'days';
const UNIT_MIN: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440 };
function splitMinutes(m: number): { n: number; unit: Unit } {
  if (m % 1440 === 0) return { n: m / 1440, unit: 'days' };
  if (m % 60 === 0) return { n: m / 60, unit: 'hours' };
  return { n: m, unit: 'minutes' };
}
const gotoValue = (g: Goto | undefined) => (!g ? 'next' : typeof g === 'string' ? g : `step:${g.step}`);
const parseGoto = (v: string): Goto => (v.startsWith('step:') ? { step: v.slice(5) } : (v as 'next' | 'exit'));

/** Phase 40.9 B — create or edit a journey (trigger, steps, goals). */
export function JourneyEditor({ open, journey, catalog, onOpenChange, onSaved }: {
  open: boolean; journey: Journey | null; catalog: GrowthCatalog | null; onOpenChange: (o: boolean) => void; onSaved: () => void;
}) {
  const templates = useApi<EmailTemplate[]>(open ? 'admin/templates' : null);
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [trigger, setTrigger] = React.useState('user.signed_up');
  const [filterPlan, setFilterPlan] = React.useState('');
  const [filterSegment, setFilterSegment] = React.useState('');
  const [goals, setGoals] = React.useState<string[]>([]);
  const [kind, setKind] = React.useState<JourneyKind>('marketing');
  const [reentry, setReentry] = React.useState<string>('');
  const [steps, setSteps] = React.useState<JourneyStep[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [drafting, setDrafting] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName(journey?.name ?? '');
    setDescription(journey?.description ?? '');
    setTrigger(journey?.trigger_event ?? 'user.signed_up');
    setFilterPlan(String(journey?.trigger_filter?.plan ?? ''));
    setFilterSegment(String(journey?.trigger_filter?.segment ?? ''));
    setGoals(journey?.goal_events ?? []);
    setKind(journey?.kind ?? 'marketing');
    setReentry(journey?.reentry_days == null ? '' : String(journey.reentry_days));
    setSteps(journey?.steps ?? [{ id: newId(), type: 'send' }]);
  }, [open, journey]);

  const sendable = (templates.data ?? []).filter((t) => !t.archived_at && t.blocks?.length);
  const update = (i: number, s: JourneyStep) => setSteps((all) => all.map((x, j) => (j === i ? s : x)));
  const move = (i: number, d: -1 | 1) => setSteps((all) => {
    const n = [...all]; const t = n[i + d]; if (!t) return all; n[i + d] = n[i]; n[i] = t; return n;
  });

  function add(type: JourneyStep['type']) {
    const id = newId();
    const s: JourneyStep = type === 'send' ? { id, type, template_id: sendable[0]?.id }
      : type === 'wait' ? { id, type, minutes: 1440 }
        : type === 'condition' ? { id, type, check: { kind: 'is_paying' }, if_true: 'next', if_false: 'exit' }
          : type === 'tag' ? { id, type, add: [] }
            : { id, type, status: 'nurturing' };
    setSteps((all) => [...all, s]);
  }

  async function aiDraft() {
    const brief = window.prompt('Describe the email for the AI to draft (a person must approve it before it can send):');
    if (!brief) return;
    setDrafting(true);
    try {
      const t = await apiPost<EmailTemplate>('admin/growth/ai-draft', { brief, category: kind === 'cold' ? 'cold' : 'tips' });
      await templates.reload();
      setSteps((all) => [...all, { id: newId(), type: 'send', template_id: t.id }]);
      toast.success('AI draft added', { description: `Review and approve "${t.name}" in Email templates before turning this journey on.` });
    } catch (e) { toast.error('Could not draft', { description: errMsg(e) }); }
    finally { setDrafting(false); }
  }

  async function save() {
    if (!name.trim()) { toast.error('Give the journey a name'); return; }
    setBusy(true);
    const filter: Record<string, string> = {};
    if (filterPlan) filter.plan = filterPlan;
    if (filterSegment) filter.segment = filterSegment;
    const body = {
      name: name.trim(), description: description.trim() || null, trigger_event: trigger,
      trigger_filter: Object.keys(filter).length ? filter : null, goal_events: goals, kind,
      reentry_days: reentry === '' ? null : Math.max(0, Number(reentry) || 0), steps,
    };
    try {
      if (journey) await apiPatch(`admin/growth/journeys/${journey.id}`, body);
      else await apiPost('admin/growth/journeys', body);
      toast.success(journey ? 'Journey saved' : 'Journey created (off until you turn it on)');
      onSaved();
    } catch (e) { toast.error('Could not save', { description: errMsg(e) }); }
    finally { setBusy(false); }
  }

  const stepOptions = (self: number) => steps.map((s, i) => (i === self ? null : <option key={s.id} value={`step:${s.id}`}>Go to step {i + 1}</option>));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{journey ? `Edit ${journey.name}` : 'New journey'}</SheetTitle>
          <SheetDescription>{journey?.is_active ? 'Changes apply to people already in it from their next step.' : 'New journeys start off. Turn it on from the list when it is ready.'}</SheetDescription>
        </SheetHeader>
        <SheetBody className="flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
            <Field label="Type" hint={kind === 'cold' ? 'Cold contacts only, cold templates only.' : kind === 'transactional' ? 'Account notices: never blocked.' : 'Consent, gap, cap and quiet hours apply.'}>
              <select value={kind} onChange={(e) => setKind(e.target.value as JourneyKind)} className={inputCls}>
                {(Object.keys(KIND_LABELS) as JourneyKind[]).map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Description"><textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={textareaCls} /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Starts when">
              <select value={trigger} onChange={(e) => setTrigger(e.target.value)} className={inputCls}>
                {(catalog?.events ?? []).map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}
              </select>
            </Field>
            <Field label="Only plan" hint="Optional">
              <select value={filterPlan} onChange={(e) => setFilterPlan(e.target.value)} className={inputCls}>
                <option value="">Any</option><option value="basic">Basic</option><option value="pro">Pro</option><option value="business">Business</option>
              </select>
            </Field>
            <Field label="Re-enter after (days)" hint="Blank = once ever"><input type="number" min={0} value={reentry} onChange={(e) => setReentry(e.target.value)} className={inputCls} /></Field>
          </div>
          {trigger === 'segment.joined' ? (
            <Field label="Segment"><input value={filterSegment} onChange={(e) => setFilterSegment(e.target.value)} placeholder="plan_pro" className={inputCls} /></Field>
          ) : null}
          <Field label="Goal: leave the journey when" hint="Unsubscribing always ends marketing journeys.">
            <div className="flex flex-wrap gap-2">
              {(catalog?.events ?? []).filter((e) => e.key !== trigger && e.key !== 'date').map((e) => {
                const on = goals.includes(e.key);
                return (
                  <button key={e.key} type="button" aria-pressed={on} onClick={() => setGoals((g) => (on ? g.filter((x) => x !== e.key) : [...g, e.key]))}
                    className={`rounded-full border px-2.5 py-1 text-[12px] ${on ? 'border-primary bg-primary-light text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}>
                    {e.label}
                  </button>
                );
              })}
            </div>
          </Field>

          <div>
            <h3 className="mb-2 text-[14px] font-semibold text-foreground">Steps</h3>
            <ol className="flex flex-col gap-3">
              {steps.map((s, i) => (
                <li key={s.id} className="rounded-lg border border-border p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Step {i + 1} · {s.type.replace('_', ' ')}</span>
                    <span className="flex gap-1">
                      <Button variant="ghost" size="sm" aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="sm" aria-label="Move down" onClick={() => move(i, 1)} disabled={i === steps.length - 1}><ArrowDown className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="sm" aria-label="Remove step" className="text-muted-foreground hover:text-danger" onClick={() => setSteps((all) => all.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                    </span>
                  </div>
                  {s.type === 'send' ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Email">
                        <select className={inputCls}
                          value={s.email_id ? `email:${s.email_id}` : s.template_id ? `tpl:${s.template_id}` : s.template_key ? `key:${s.template_key}` : ''}
                          onChange={(e) => {
                            const v = e.target.value;
                            const base = { id: s.id, type: 'send' as const, subject_b: s.subject_b, props: s.props };
                            update(i, v.startsWith('email:') ? { ...base, email_id: v.slice(6), subject_b: undefined } : v.startsWith('key:') ? { ...base, template_key: v.slice(4) } : { ...base, template_id: v.slice(4) });
                          }}>
                          <option value="">Choose an email</option>
                          {s.template_key && !sendable.some((t) => t.key === s.template_key) ? <option value={`key:${s.template_key}`}>{s.template_key}</option> : null}
                          <optgroup label="Templates you can edit">
                            {sendable.map((t) => <option key={t.id} value={t.key && s.template_key === t.key ? `key:${t.key}` : `tpl:${t.id}`}>{t.name}{t.needs_approval ? ' (needs approval)' : !t.is_active ? ' (off)' : ''}</option>)}
                          </optgroup>
                          <optgroup label="Built-in emails">
                            {(catalog?.emails ?? []).map((e) => <option key={e.id} value={`email:${e.id}`}>{e.name}</option>)}
                          </optgroup>
                        </select>
                      </Field>
                      {!s.email_id ? (
                        <Field label="Subject B (A/B test)" hint="Optional. Winner by open rate after 100 sends each.">
                          <input value={s.subject_b ?? ''} onChange={(e) => update(i, { ...s, subject_b: e.target.value || undefined })} className={inputCls} />
                        </Field>
                      ) : null}
                    </div>
                  ) : null}
                  {s.type === 'wait' ? (() => {
                    const { n, unit } = splitMinutes(s.minutes);
                    return (
                      <div className="flex gap-2">
                        <input type="number" min={1} value={n} onChange={(e) => update(i, { ...s, minutes: Math.max(1, Number(e.target.value) || 1) * UNIT_MIN[unit] })} className={`${inputCls} w-28`} aria-label="Wait amount" />
                        <select value={unit} onChange={(e) => update(i, { ...s, minutes: n * UNIT_MIN[e.target.value as Unit] })} className={inputCls} aria-label="Wait unit">
                          <option value="minutes">Minutes</option><option value="hours">Hours</option><option value="days">Days</option>
                        </select>
                      </div>
                    );
                  })() : null}
                  {s.type === 'condition' ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="If">
                        <select value={s.check.kind} onChange={(e) => update(i, { ...s, check: { kind: e.target.value as ConditionKind } })} className={inputCls}>
                          {(catalog?.conditions ?? []).map((c) => <option key={c.kind} value={c.kind}>{c.label}</option>)}
                        </select>
                      </Field>
                      {catalog?.conditions.find((c) => c.kind === s.check.kind)?.needsValue ? (
                        <Field label="Value"><input value={s.check.value ?? ''} onChange={(e) => update(i, { ...s, check: { ...s.check, value: e.target.value } })} className={inputCls} /></Field>
                      ) : <div />}
                      <Field label="Then">
                        <select value={gotoValue(s.if_true)} onChange={(e) => update(i, { ...s, if_true: parseGoto(e.target.value) })} className={inputCls}>
                          <option value="next">Continue</option><option value="exit">Leave the journey</option>{stepOptions(i)}
                        </select>
                      </Field>
                      <Field label="Otherwise">
                        <select value={gotoValue(s.if_false ?? 'exit')} onChange={(e) => update(i, { ...s, if_false: parseGoto(e.target.value) })} className={inputCls}>
                          <option value="next">Continue</option><option value="exit">Leave the journey</option>{stepOptions(i)}
                        </select>
                      </Field>
                    </div>
                  ) : null}
                  {s.type === 'tag' ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Add tags" hint="Comma separated"><input value={(s.add ?? []).join(', ')} onChange={(e) => update(i, { ...s, add: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} className={inputCls} /></Field>
                      <Field label="Remove tags"><input value={(s.remove ?? []).join(', ')} onChange={(e) => update(i, { ...s, remove: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} className={inputCls} /></Field>
                    </div>
                  ) : null}
                  {s.type === 'update_lead' ? (
                    <Field label="Set lead status">
                      <select value={s.status} onChange={(e) => update(i, { ...s, status: e.target.value as typeof s.status })} className={inputCls}>
                        {LEAD_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                      </select>
                    </Field>
                  ) : null}
                </li>
              ))}
            </ol>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => add('send')}><Plus className="h-4 w-4" />Send</Button>
              <Button variant="outline" size="sm" onClick={() => add('wait')}><Plus className="h-4 w-4" />Wait</Button>
              <Button variant="outline" size="sm" onClick={() => add('condition')}><Plus className="h-4 w-4" />Condition</Button>
              <Button variant="outline" size="sm" onClick={() => add('tag')}><Plus className="h-4 w-4" />Tag</Button>
              <Button variant="outline" size="sm" onClick={() => add('update_lead')}><Plus className="h-4 w-4" />Update lead</Button>
              <Button variant="ghost" size="sm" onClick={aiDraft} disabled={drafting}>{drafting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}AI draft an email</Button>
            </div>
          </div>
        </SheetBody>
        <SheetFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{journey ? 'Save journey' : 'Create journey'}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
