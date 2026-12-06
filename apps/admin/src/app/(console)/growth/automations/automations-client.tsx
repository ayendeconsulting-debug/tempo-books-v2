'use client';

import * as React from 'react';
import { Loader2, Plus, Trash2, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@tempo/ui/dialog';
import { cn } from '@tempo/ui/utils';
import { apiDelete, apiPost, useApi } from '@/lib/api';
import { date, duration } from '@/lib/format';
import { useConfirm } from '@/components/confirm';
import { type Column, DataTable, Empty, Field, Page, PageTitle, Panel, RefreshButton, inputCls } from '@/components/kit';
import { type AutomationRule, type EmailTemplate, TRIGGER_LABELS, errMsg } from '../shared';

/** Phase 40.7 — emails Tempo sends on its own when something happens. */
export function AutomationsClient() {
  const confirm = useConfirm();
  const list = useApi<AutomationRule[]>('admin/automations');
  const templates = useApi<EmailTemplate[]>('admin/templates');
  const [creating, setCreating] = React.useState(false);
  const tplName = (id: string) => templates.data?.find((t) => t.id === id)?.name ?? '—';

  function toggle(a: AutomationRule) {
    const off = a.is_active;
    confirm({ title: off ? `Pause ${a.name}?` : `Turn on ${a.name}?`, confirmLabel: off ? 'Pause' : 'Turn on', destructive: off,
      description: off ? 'No more emails are sent for this trigger until you turn it back on.' : `Emails start going out on "${TRIGGER_LABELS[a.trigger_event] ?? a.trigger_event}".` },
    async () => {
      try {
        const r = await apiPost<{ is_active: boolean }>(`admin/automations/${a.id}/toggle`);
        list.setData((d) => (d ?? []).map((x) => (x.id === a.id ? { ...x, is_active: r.is_active } : x)));
        toast.success(r.is_active ? 'Automation on' : 'Automation paused');
      } catch (e) { toast.error('Could not change it', { description: errMsg(e) }); }
    });
  }

  function remove(a: AutomationRule) {
    confirm({ title: `Delete ${a.name}?`, destructive: true, confirmLabel: 'Delete', description: 'The rule is removed. Emails already sent are not affected.' }, async () => {
      try {
        await apiDelete(`admin/automations/${a.id}`);
        list.setData((d) => (d ?? []).filter((x) => x.id !== a.id));
        toast.success('Automation deleted');
      } catch (e) { toast.error('Could not delete', { description: errMsg(e) }); }
    });
  }

  const columns: Column<AutomationRule>[] = [
    { key: 'name', header: 'Automation', cell: (a) => <div className="min-w-0"><p className="truncate font-medium text-foreground">{a.name}</p><p className="text-[12px] text-muted-foreground">Since {date(a.created_at)}</p></div> },
    { key: 'trigger', header: 'When', cell: (a) => <span className="text-[13px] text-foreground">{TRIGGER_LABELS[a.trigger_event] ?? a.trigger_event}</span> },
    { key: 'delay', header: 'Wait', hideBelow: 'md', cell: (a) => <span className="text-muted-foreground">{a.delay_minutes ? duration(a.delay_minutes * 60) : 'Right away'}</span> },
    { key: 'template', header: 'Sends', hideBelow: 'lg', cell: (a) => <span className="font-mono text-[12px] text-muted-foreground">{tplName(a.template_id)}</span> },
    {
      key: 'on', header: 'On', align: 'right',
      cell: (a) => (
        <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button type="button" role="switch" aria-checked={a.is_active} aria-label={`${a.name} ${a.is_active ? 'on' : 'off'}`} onClick={() => toggle(a)}
            className={cn('relative h-6 w-10 rounded-full transition-colors', a.is_active ? 'bg-primary' : 'bg-muted-foreground/30')}>
            <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform', a.is_active ? 'translate-x-[18px]' : 'translate-x-0.5')} />
          </button>
          <Button variant="ghost" size="sm" aria-label={`Delete ${a.name}`} className="text-muted-foreground hover:text-danger" onClick={() => remove(a)}><Trash2 className="h-4 w-4" /></Button>
        </span>
      ),
    },
  ];

  return (
    <Page>
      <PageTitle eyebrow="Growth" title="Automations"
        description="Emails that go out on their own when something happens, such as a new sign-up or a failed payment."
        actions={<><RefreshButton onClick={list.reload} loading={list.loading} /><Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" />New automation</Button></>} />
      <Panel flush>
        <DataTable columns={columns} rows={list.data} rowKey={(a) => a.id} loading={list.loading} error={list.error} onRetry={list.reload}
          empty={<Empty icon={<Workflow />} title="No automations" description="Send a welcome email, a payment reminder and more without lifting a finger."
            action={<Button size="sm" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />New automation</Button>} />} />
      </Panel>
      <NewAutomation open={creating} onOpenChange={setCreating} templates={(templates.data ?? []).filter((t) => t.is_active)} onDone={() => void list.reload()} />
    </Page>
  );
}

function NewAutomation({ open, onOpenChange, templates, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; templates: EmailTemplate[]; onDone: () => void }) {
  const [name, setName] = React.useState('');
  const [trigger, setTrigger] = React.useState('user.created');
  const [tpl, setTpl] = React.useState('');
  const [delay, setDelay] = React.useState(0);
  const [unit, setUnit] = React.useState<'minutes' | 'hours' | 'days'>('minutes');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setName(''); setTrigger('user.created'); setTpl(''); setDelay(0); setUnit('minutes'); } }, [open]);

  async function save() {
    if (!name.trim() || !tpl) { toast.error('Name and template are required'); return; }
    setBusy(true);
    try {
      const mins = delay * (unit === 'days' ? 1440 : unit === 'hours' ? 60 : 1);
      await apiPost('admin/automations', { name: name.trim(), trigger_event: trigger, template_id: tpl, delay_minutes: Math.max(0, Math.round(mins)) });
      toast.success('Automation created');
      onOpenChange(false);
      onDone();
    } catch (e) { toast.error('Could not create', { description: errMsg(e) }); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>New automation</DialogTitle><DialogDescription>It starts on as soon as you create it.</DialogDescription></DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Name" required><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Welcome email" className={inputCls} /></Field>
          <Field label="When this happens"><select value={trigger} onChange={(e) => setTrigger(e.target.value)} className={inputCls}>{Object.entries(TRIGGER_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Send this template" required>
            <select value={tpl} onChange={(e) => setTpl(e.target.value)} className={inputCls}>
              <option value="">Choose a template</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="Wait before sending">
            <div className="flex gap-2">
              <input type="number" min={0} value={delay} onChange={(e) => setDelay(Number(e.target.value) || 0)} className={`${inputCls} w-28`} />
              <select value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)} className={inputCls}><option value="minutes">Minutes</option><option value="hours">Hours</option><option value="days">Days</option></select>
            </div>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Create</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
