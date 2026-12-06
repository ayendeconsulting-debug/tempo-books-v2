'use client';

import * as React from 'react';
import { BarChart3, FlaskConical, Loader2, Pencil, Plus, Settings2, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@tempo/ui/dialog';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@tempo/ui/sheet';
import { cn } from '@tempo/ui/utils';
import { apiPatch, apiPost, useApi } from '@/lib/api';
import { dateTime, duration } from '@/lib/format';
import { useConfirm } from '@/components/confirm';
import { Empty, ErrorState, Field, Page, PageTitle, Panel, Pill, RefreshButton, Stat, StatGrid, inputCls } from '@/components/kit';
import {
  type GrowthCatalog, type GrowthOverview, type GrowthSettings, type Journey, type JourneyEnrollment, type JourneyEnrollmentStats,
  type JourneyStep, type StepStats, KIND_LABELS, Switch, errMsg, pct,
} from '../shared';
import { JourneyEditor } from './journey-editor';

/** Short human summary of a step. */
export function stepSummary(s: JourneyStep, catalog: GrowthCatalog | null): string {
  switch (s.type) {
    case 'send': {
      if (s.email_id) return `Send "${catalog?.emails.find((e) => e.id === s.email_id)?.name ?? s.email_id}"`;
      return `Send template ${s.template_key ?? 'chosen template'}${s.subject_b ? ' (subject A/B)' : ''}`;
    }
    case 'wait': return `Wait ${duration(s.minutes * 60)}`;
    case 'condition': {
      const c = catalog?.conditions.find((x) => x.kind === s.check.kind)?.label ?? s.check.kind;
      return `If ${c.replace('…', '')}${s.check.value ? ` ${s.check.value}` : ''}`;
    }
    case 'tag': return `Tag ${[...(s.add ?? []).map((t) => `+${t}`), ...(s.remove ?? []).map((t) => `−${t}`)].join(' ')}`;
    case 'update_lead': return `Mark lead ${s.status}`;
  }
}

/** Phase 40.9 B — journeys: hands-off email that reacts to what people do. */
export function JourneysClient() {
  const confirm = useConfirm();
  const list = useApi<{ journeys: Journey[]; stats: { enrollments: JourneyEnrollmentStats[] } }>('admin/growth/journeys');
  const overview = useApi<GrowthOverview>('admin/growth/overview');
  const catalog = useApi<GrowthCatalog>('admin/growth/catalog');
  const [editing, setEditing] = React.useState<Journey | 'new' | null>(null);
  const [viewing, setViewing] = React.useState<Journey | null>(null);
  const [rules, setRules] = React.useState(false);
  const eventLabel = (k: string) => catalog.data?.events.find((e) => e.key === k)?.label ?? k;
  const statsFor = (id: string) => list.data?.stats.enrollments.find((s) => s.journey_id === id);
  const o = overview.data;

  function reload() { void list.reload(); void overview.reload(); }

  function toggle(j: Journey) {
    const turnOn = !j.is_active;
    confirm({
      title: turnOn ? `Turn on ${j.name}?` : `Turn off ${j.name}?`,
      confirmLabel: turnOn ? 'Turn on' : 'Turn off', destructive: !turnOn,
      description: turnOn
        ? `New people enter when "${eventLabel(j.trigger_event)}" happens. ${j.kind === 'marketing' ? 'Consent, the 3-day gap, the daily cap and quiet hours all apply.' : ''}`
        : 'Nobody new enters, and people already in it wait where they are until you turn it back on.',
    }, async () => {
      try {
        await apiPost(`admin/growth/journeys/${j.id}/${turnOn ? 'activate' : 'deactivate'}`);
        toast.success(turnOn ? 'Journey on' : 'Journey off');
        reload();
      } catch (e) { toast.error('Could not change it', { description: errMsg(e) }); }
    });
  }

  function testOnMe(j: Journey) {
    confirm({
      title: `Run ${j.name} on yourself?`, confirmLabel: 'Start test',
      description: `Every email in this journey goes to your own address. Consent and quiet hours are skipped for this run only. Waits are multiplied by the wait scale in Sending rules (now ${o?.wait_scale ?? 1}); set it to 0.001 to turn days into minutes.`,
    }, async () => {
      try {
        const r = await apiPost<{ to: string }>(`admin/growth/journeys/${j.id}/test`, {});
        toast.success('Test started', { description: `Emails go to ${r.to}.` });
        reload();
      } catch (e) { toast.error('Could not start the test', { description: errMsg(e) }); }
    });
  }

  function pauseAll() {
    const pausing = !o?.paused;
    confirm({
      title: pausing ? 'Pause all marketing email?' : 'Resume marketing email?', destructive: pausing,
      confirmLabel: pausing ? 'Pause everything' : 'Resume',
      description: pausing
        ? 'Journeys hold their place and campaigns wait. Account notices (receipts, failed payments, invoices) keep going.'
        : 'Journeys and campaigns pick up where they stopped, within the daily cap and quiet hours.',
    }, async () => {
      try {
        await apiPost('admin/growth/pause', { paused: pausing });
        toast.success(pausing ? 'Marketing email paused' : 'Marketing email resumed');
        void overview.reload();
      } catch (e) { toast.error('Could not change it', { description: errMsg(e) }); }
    });
  }

  const journeys = list.data?.journeys ?? [];

  return (
    <Page>
      <PageTitle eyebrow="Growth" title="Journeys"
        description="Emails that go out on their own when something happens, in steps: send, wait, check, branch. People leave as soon as they reach the goal."
        actions={<>
          <RefreshButton onClick={reload} loading={list.loading} />
          <Button variant="outline" onClick={() => setRules(true)}><Settings2 className="h-4 w-4" />Sending rules</Button>
          <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" />New journey</Button>
        </>} />

      <Panel className={cn('mb-6', o?.paused && 'border-warning/60')} bodyClassName="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Switch on={!o?.paused} onChange={pauseAll} label="Marketing email on" disabled={!o} />
          <div>
            <p className="text-[14px] font-semibold text-foreground">{o?.paused ? 'Marketing email is paused' : 'Marketing email is on'}</p>
            <p className="text-[13px] text-muted-foreground">Account notices are never paused.{o?.test_mode ? ' Test mode is on: gap and quiet hours are skipped.' : ''}</p>
          </div>
        </div>
        {o ? <Pill tone={o.marketing_sent_today >= o.daily_cap ? 'bad' : 'neutral'}>{o.marketing_sent_today} of {o.daily_cap} sent today</Pill> : null}
      </Panel>

      <StatGrid className="mb-6">
        <Stat label="Can be emailed" value={o?.contacts.mailable ?? 0} loading={!o} note={o ? `${o.contacts.express} express, ${o.contacts.implied} implied` : undefined} />
        <Stat label="Consent expired" value={o?.contacts.expired ?? 0} loading={!o} note="Implied consent past its CASL window" tone="warn" />
        <Stat label="In a journey now" value={o?.active_enrollments ?? 0} loading={!o} />
        <Stat label="Journeys on" value={o ? `${o.journeys.live} of ${o.journeys.total}` : 0} loading={!o} />
      </StatGrid>

      {list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.data ? <div className="skeleton h-40 w-full rounded-xl" /> : null}
      {list.data && !journeys.length ? (
        <Panel><Empty icon={<Workflow />} title="No journeys yet" description="Create one, or reload once the API has seeded the prebuilt journeys." /></Panel>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {journeys.map((j) => {
          const st = statsFor(j.id);
          return (
            <Panel key={j.id} bodyClassName="flex h-full flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-foreground">{j.name}</h2>
                    <Pill tone={j.kind === 'transactional' ? 'info' : j.kind === 'cold' ? 'warn' : 'neutral'}>{KIND_LABELS[j.kind]}</Pill>
                    {j.key ? <Pill>Prebuilt</Pill> : null}
                  </div>
                  {j.description ? <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{j.description}</p> : null}
                </div>
                <Switch on={j.is_active} onChange={() => toggle(j)} label={`${j.name} ${j.is_active ? 'on' : 'off'}`} />
              </div>
              <p className="text-[13px] text-foreground"><span className="text-muted-foreground">When:</span> {eventLabel(j.trigger_event)}
                {j.goal_events.length ? <><span className="text-muted-foreground"> · Goal:</span> {j.goal_events.map(eventLabel).join(', ')}</> : null}</p>
              <ol className="flex flex-wrap gap-1.5">
                {j.steps.map((s, i) => (
                  <li key={s.id} className={cn('rounded-md border px-2 py-1 text-[12px]', s.type === 'send' ? 'border-primary/30 bg-primary-light text-primary' : 'border-border text-muted-foreground')}>
                    {i + 1}. {stepSummary(s, catalog.data)}
                  </li>
                ))}
              </ol>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <p className="text-[12px] tabular-nums text-muted-foreground">
                  {st ? `${st.active} in now · ${st.goals} reached goal · ${st.total} total` : 'Nobody yet'}
                </p>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setViewing(j)}><BarChart3 className="h-4 w-4" />Results</Button>
                  <Button variant="ghost" size="sm" onClick={() => testOnMe(j)}><FlaskConical className="h-4 w-4" />Test on me</Button>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(j)}><Pencil className="h-4 w-4" />Edit</Button>
                </div>
              </div>
            </Panel>
          );
        })}
      </div>

      <JourneyEditor open={!!editing} journey={editing === 'new' ? null : editing} catalog={catalog.data}
        onOpenChange={(o2) => !o2 && setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
      <JourneyResults journey={viewing} catalog={catalog.data} onOpenChange={(o2) => !o2 && setViewing(null)} />
      <SendingRules open={rules} onOpenChange={setRules} onSaved={() => void overview.reload()} />
    </Page>
  );
}

function JourneyResults({ journey, catalog, onOpenChange }: { journey: Journey | null; catalog: GrowthCatalog | null; onOpenChange: (o: boolean) => void }) {
  const detail = useApi<{ journey: Journey; sends: StepStats[] }>(journey ? `admin/growth/journeys/${journey.id}` : null);
  const people = useApi<JourneyEnrollment[]>(journey ? `admin/growth/journeys/${journey.id}/enrollments` : null);
  const steps = detail.data?.journey.steps ?? journey?.steps ?? [];
  return (
    <Sheet open={!!journey} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{journey?.name} results</SheetTitle>
          <SheetDescription>Opens and clicks come from Resend. A conversion is someone reaching the goal after an email.</SheetDescription>
        </SheetHeader>
        <SheetBody className="flex flex-col gap-6">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead><tr className="text-left text-[12px] text-muted-foreground"><th className="py-2 pr-3 font-medium">Email step</th><th className="px-2 font-medium">Sent</th><th className="px-2 font-medium">Opened</th><th className="px-2 font-medium">Clicked</th><th className="px-2 font-medium">Bounced</th><th className="px-2 font-medium">Converted</th></tr></thead>
              <tbody>
                {steps.filter((s) => s.type === 'send').flatMap((s) => {
                  const rows = (detail.data?.sends ?? []).filter((r) => r.step_id === s.id);
                  if (!rows.length) rows.push({ step_id: s.id, variant: null, sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, unsubscribed: 0, converted: 0, id: '' });
                  return rows.map((r) => (
                    <tr key={`${s.id}-${r.variant ?? ''}`} className="border-t border-border tabular-nums">
                      <td className="py-2 pr-3 text-foreground">{stepSummary(s, catalog)}{r.variant ? <span className="ml-1 text-muted-foreground">subject {r.variant.toUpperCase()}</span> : null}</td>
                      <td className="px-2">{r.sent}</td><td className="px-2">{pct(r.opened, r.sent)}</td><td className="px-2">{pct(r.clicked, r.sent)}</td>
                      <td className="px-2">{r.bounced}</td><td className="px-2">{r.converted}</td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
          <div>
            <h3 className="mb-2 text-[14px] font-semibold text-foreground">Recent people</h3>
            {people.loading && !people.data ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : null}
            <ul className="divide-y divide-border rounded-lg border border-border">
              {(people.data ?? []).slice(0, 50).map((p) => (
                <li key={p.id} className="flex flex-col gap-0.5 px-3 py-2 text-[13px] sm:flex-row sm:items-center sm:justify-between">
                  <span className="truncate text-foreground">{p.email}</span>
                  <span className="text-[12px] text-muted-foreground">
                    {p.status === 'active' ? `Step ${p.step_index + 1}${p.next_run_at ? `, next ${dateTime(p.next_run_at)}` : ''}${p.last_error ? ` (${p.last_error})` : ''}` : `${p.status}${p.exit_reason ? `: ${p.exit_reason}` : ''}`}
                  </span>
                </li>
              ))}
              {people.data && !people.data.length ? <li className="px-3 py-4 text-center text-[13px] text-muted-foreground">Nobody has entered yet.</li> : null}
            </ul>
          </div>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

function SendingRules({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  const s = useApi<GrowthSettings>(open ? 'admin/growth/settings' : null);
  const [form, setForm] = React.useState<GrowthSettings | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (s.data) setForm(s.data); }, [s.data]);
  const set = <K extends keyof GrowthSettings>(k: K, v: GrowthSettings[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  async function save() {
    if (!form) return;
    setBusy(true);
    try {
      const { updated_at: _u, ...body } = form;
      await apiPatch('admin/growth/settings', body);
      toast.success('Sending rules saved');
      onSaved();
      onOpenChange(false);
    } catch (e) { toast.error('Could not save', { description: errMsg(e) }); }
    finally { setBusy(false); }
  }

  const num = (k: keyof GrowthSettings, label: string, hint?: string, step = 1) => (
    <Field label={label} hint={hint}>
      <input type="number" step={step} value={String(form?.[k] ?? '')} onChange={(e) => set(k, Number(e.target.value) as never)} className={inputCls} />
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Sending rules</DialogTitle>
          <DialogDescription>Safety limits for every marketing email from journeys and campaigns. Account notices are never limited.</DialogDescription>
        </DialogHeader>
        {!form ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : (
          <div className="grid max-h-[60vh] gap-4 overflow-y-auto sm:grid-cols-2">
            {num('daily_cap', 'Daily cap', 'Most marketing emails per day')}
            {num('marketing_gap_days', 'Days between emails', 'Per person, all marketing')}
            {num('window_start_hour', 'Send from (hour)', 'In each person’s time zone')}
            {num('window_end_hour', 'Send until (hour)')}
            <Field label="Default time zone"><input value={form.default_timezone} onChange={(e) => set('default_timezone', e.target.value)} className={inputCls} /></Field>
            {num('large_send_threshold', 'Type to confirm above', 'Campaign size that needs typing the count')}
            {num('bank_reminder_days', 'No bank after (days)', 'When "No bank connected" fires')}
            {num('lead_lost_days', 'Lead lost after (days)', 'No activity, not converted')}
            {num('wait_scale', 'Wait scale', '1 = real time. 0.001 turns days into minutes for testing.', 0.001)}
            <Field label="Test mode" hint="Skips the gap and quiet hours. Consent still applies.">
              <div className="flex h-10 items-center"><Switch on={form.test_mode} onChange={() => set('test_mode', !form.test_mode)} label="Test mode" /></div>
            </Field>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={busy || !form}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save rules</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

