'use client';

import * as React from 'react';
import { Eye, Loader2, Mail, MoreHorizontal, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@tempo/ui/dropdown-menu';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@tempo/ui/sheet';
import { api, apiDelete, apiPost, useApi } from '@/lib/api';
import { date } from '@/lib/format';
import { useConfirm } from '@/components/confirm';
import {
  type Column, DataTable, Empty, Field, Page, PageTitle, Panel, Pill, RefreshButton, SearchInput, Segmented, inputCls, textareaCls,
} from '@/components/kit';
import { type EmailTemplate, EmailPreview, errMsg, usePreview } from '../shared';

interface Form { name: string; description: string; subject: string; html_body: string; from_email: string; from_name: string; variables: string }
const EMPTY: Form = { name: '', description: '', subject: '', html_body: '', from_email: 'admin@gettempo.ca', from_name: 'Tempo Books', variables: '' };
const parseVars = (raw: string) => raw.split(',').map((v) => v.trim()).filter(Boolean);

/** Phase 40.7 — email templates used by campaigns and automations. */
export function TemplatesClient() {
  const confirm = useConfirm();
  const list = useApi<EmailTemplate[]>('admin/templates');
  const preview = usePreview();
  const [filter, setFilter] = React.useState<'all' | 'active' | 'off'>('all');
  const [q, setQ] = React.useState('');
  const [editing, setEditing] = React.useState<EmailTemplate | 'new' | null>(null);

  const rows = (list.data ?? []).filter((t) =>
    (filter === 'all' || (filter === 'active' ? t.is_active : !t.is_active)) &&
    (!q || `${t.name} ${t.subject} ${t.description ?? ''}`.toLowerCase().includes(q.toLowerCase())));

  async function showPreview(t: EmailTemplate, vars: Record<string, string> = {}) {
    try {
      const r = await apiPost<{ subject: string; html: string }>(`admin/templates/${t.id}/preview`, { vars });
      preview.show(r.subject, r.html, t);
    } catch (e) { toast.error('Preview failed', { description: errMsg(e) }); }
  }

  function toggle(t: EmailTemplate) {
    const off = t.is_active;
    confirm({
      title: off ? `Turn off ${t.name}?` : `Turn on ${t.name}?`,
      description: off ? 'Campaigns can no longer use it and automations that send it stop sending.' : 'It can be picked for campaigns and automations again.',
      confirmLabel: off ? 'Turn off' : 'Turn on', destructive: off,
    }, async () => {
      try {
        if (off) await apiDelete(`admin/templates/${t.id}`); else await apiPost(`admin/templates/${t.id}/reactivate`);
        list.setData((d) => (d ?? []).map((x) => (x.id === t.id ? { ...x, is_active: !off } : x)));
        toast.success(off ? 'Template turned off' : 'Template turned on');
      } catch (e) { toast.error('Could not change it', { description: errMsg(e) }); }
    });
  }

  function remove(t: EmailTemplate) {
    confirm({
      title: `Delete ${t.name} for good?`, destructive: true, typeToConfirm: 'delete', confirmLabel: 'Delete',
      description: 'The template is removed permanently. Turning it off is usually enough.',
    }, async () => {
      try {
        await apiPost(`admin/templates/${t.id}/delete`);
        list.setData((d) => (d ?? []).filter((x) => x.id !== t.id));
        toast.success('Template deleted');
      } catch (e) { toast.error('Could not delete', { description: errMsg(e) }); }
    });
  }

  const columns: Column<EmailTemplate>[] = [
    {
      key: 'name', header: 'Template',
      cell: (t) => (
        <div className="min-w-0">
          <p className="truncate font-mono text-[13px] font-semibold text-foreground">{t.name}</p>
          <p className="max-w-[340px] truncate text-[12px] text-muted-foreground">{t.subject}</p>
        </div>
      ),
    },
    { key: 'vars', header: 'Variables', hideBelow: 'lg', cell: (t) => t.variables?.length ? <span className="text-[12px] text-muted-foreground">{t.variables.length}</span> : <span className="text-muted-foreground">—</span> },
    { key: 'from', header: 'From', hideBelow: 'xl', cell: (t) => <span className="text-[13px] text-muted-foreground">{t.from_email || '—'}</span> },
    { key: 'updated', header: 'Updated', hideBelow: 'md', cell: (t) => <span className="text-muted-foreground">{date(t.updated_at)} · v{t.version}</span> },
    { key: 'status', header: 'Status', cell: (t) => <Pill tone={t.is_active ? 'good' : 'neutral'} dot>{t.is_active ? 'On' : 'Off'}</Pill> },
    {
      key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right', width: '56px',
      cell: (t) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" aria-label={`Actions for ${t.name}`} onClick={(e) => e.stopPropagation()}><MoreHorizontal className="h-4 w-4" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem onSelect={() => void showPreview(t)}><Eye className="h-4 w-4" />Preview</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setEditing(t)}><Pencil className="h-4 w-4" />Edit</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toggle(t)}><Power className="h-4 w-4" />{t.is_active ? 'Turn off' : 'Turn on'}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-danger focus:text-danger" onSelect={() => remove(t)}><Trash2 className="h-4 w-4" />Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <Page>
      <PageTitle eyebrow="Growth" title="Email templates"
        description="Every email Tempo sends from campaigns and automations. Changes apply right away, no deploy needed."
        actions={<><RefreshButton onClick={list.reload} loading={list.loading} /><Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" />New template</Button></>} />
      <Panel flush>
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <Segmented label="Status" value={filter} onChange={setFilter} options={[
            { value: 'all', label: 'All', count: list.data?.length },
            { value: 'active', label: 'On', count: list.data?.filter((t) => t.is_active).length },
            { value: 'off', label: 'Off', count: list.data?.filter((t) => !t.is_active).length },
          ]} />
          <SearchInput value={q} onChange={setQ} placeholder="Name or subject" />
        </div>
        <DataTable columns={columns} rows={list.data ? rows : undefined} rowKey={(t) => t.id} loading={list.loading} error={list.error} onRetry={list.reload}
          onRowClick={(t) => setEditing(t)}
          empty={<Empty icon={<Mail />} title="No templates" description="Create a template to use in campaigns and automations."
            action={<Button size="sm" onClick={() => setEditing('new')}><Plus className="h-4 w-4" />New template</Button>} />} />
      </Panel>

      <TemplateEditor target={editing} onClose={() => setEditing(null)} onSaved={() => { void list.reload(); }} onPreview={showPreview} />
      <EmailPreview open={preview.state.open} onOpenChange={preview.setOpen} subject={preview.state.subject} html={preview.state.html}
        onEdit={preview.state.template ? () => { preview.setOpen(false); setEditing(preview.state.template!); } : undefined} />
    </Page>
  );
}

function TemplateEditor({
  target, onClose, onSaved, onPreview,
}: { target: EmailTemplate | 'new' | null; onClose: () => void; onSaved: () => void; onPreview: (t: EmailTemplate, vars: Record<string, string>) => Promise<void> }) {
  const editing = target && target !== 'new' ? target : null;
  const [form, setForm] = React.useState<Form>(EMPTY);
  const [sample, setSample] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [previewing, setPreviewing] = React.useState(false);

  React.useEffect(() => {
    if (!target) return;
    setSample({});
    setForm(editing ? {
      name: editing.name, description: editing.description ?? '', subject: editing.subject, html_body: editing.html_body,
      from_email: editing.from_email ?? 'admin@gettempo.ca', from_name: editing.from_name ?? 'Tempo Books', variables: (editing.variables ?? []).join(', '),
    } : EMPTY);
  }, [target, editing]);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const vars = parseVars(form.variables);

  async function save() {
    if (!form.name.trim() || !form.subject.trim() || !form.html_body.trim()) { toast.error('Name, subject and body are required'); return; }
    setSaving(true);
    const payload = {
      description: form.description.trim(), subject: form.subject.trim(), html_body: form.html_body,
      from_email: form.from_email.trim() || 'admin@gettempo.ca', from_name: form.from_name.trim() || 'Tempo Books', variables: vars,
    };
    try {
      if (editing) await api(`admin/templates/${editing.id}`, { method: 'PATCH', body: payload });
      else await apiPost('admin/templates', { name: form.name.trim(), ...payload });
      toast.success(editing ? 'Template saved' : 'Template created');
      onSaved();
      onClose();
    } catch (e) { toast.error('Could not save', { description: errMsg(e) }); }
    finally { setSaving(false); }
  }

  return (
    <Sheet open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{editing ? `Edit ${editing.name}` : 'New template'}</SheetTitle>
          <SheetDescription>{editing ? 'Saving creates a new version. Campaigns already sent keep what they sent.' : 'Use {{variable}} in the subject or body for values filled in per email.'}</SheetDescription>
        </SheetHeader>
        <SheetBody className="flex flex-col gap-4">
          <Field label="Name" required hint={editing ? 'Names cannot change, because code and automations refer to them.' : 'Short and unique, for example welcome_basic.'}>
            <input value={form.name} onChange={set('name')} disabled={!!editing} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Description"><input value={form.description} onChange={set('description')} className={inputCls} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="From name"><input value={form.from_name} onChange={set('from_name')} className={inputCls} /></Field>
            <Field label="From email"><input value={form.from_email} onChange={set('from_email')} className={inputCls} type="email" /></Field>
          </div>
          <Field label="Subject" required><input value={form.subject} onChange={set('subject')} className={inputCls} /></Field>
          <Field label="HTML body" required><textarea value={form.html_body} onChange={set('html_body')} rows={14} spellCheck={false} className={`${textareaCls} font-mono text-[12px] leading-relaxed`} /></Field>
          <Field label="Variables" hint="Comma separated, for example first_name, plan_name">
            <input value={form.variables} onChange={set('variables')} className={`${inputCls} font-mono`} />
          </Field>
          {editing && vars.length ? (
            <div className="rounded-lg border border-border bg-muted/40 p-4">
              <p className="mb-3 text-[13px] font-medium text-foreground">Sample values for the preview</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {vars.map((v) => (
                  <label key={v} className="flex flex-col gap-1">
                    <span className="font-mono text-[12px] text-muted-foreground">{`{{${v}}}`}</span>
                    <input value={sample[v] ?? ''} onChange={(e) => setSample((s) => ({ ...s, [v]: e.target.value }))} className={inputCls} />
                  </label>
                ))}
              </div>
            </div>
          ) : null}
        </SheetBody>
        <SheetFooter className="flex-row justify-between gap-2">
          {editing ? (
            <Button variant="outline" disabled={previewing} onClick={async () => { setPreviewing(true); await onPreview(editing, sample); setPreviewing(false); }}>
              {previewing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}Preview saved version
            </Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{editing ? 'Save' : 'Create'}</Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
