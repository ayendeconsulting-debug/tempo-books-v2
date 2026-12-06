'use client';

import * as React from 'react';
import {
  ArrowDown, ArrowUp, CheckCircle2, Eye, Heading, Image as ImageIcon, Loader2, Mail, Minus, MoreHorizontal, MousePointerClick,
  Pencil, Plus, Power, Send, Trash2, Type,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@tempo/ui/dropdown-menu';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@tempo/ui/sheet';
import { api, apiDelete, apiPost, useApi } from '@/lib/api';
import { date } from '@/lib/format';
import { useConfirm } from '@/components/confirm';
import {
  type Column, DataTable, Empty, Field, Page, PageTitle, Panel, Pill, RefreshButton, SearchInput, Segmented, SelectField, inputCls, textareaCls,
} from '@/components/kit';
import {
  type Block, CATEGORY_LABELS, type EmailTemplate, EmailFrame, EmailPreview, PlainText, PreviewControls, type TemplateCategory,
  errMsg, type FrameWidth, usePreview,
} from '../shared';

interface Form {
  name: string; description: string; subject: string; preview: string; category: TemplateCategory;
  from_email: string; from_name: string; blocks: Block[];
}
const EMPTY: Form = {
  name: '', description: '', subject: '', preview: '', category: 'tips', from_email: 'hello@gettempo.ca', from_name: 'Tempo Books',
  blocks: [{ type: 'heading', text: 'Hi {{first_name}}' }, { type: 'text', text: 'Write your message here.' }],
};

const NEW_BLOCK: Record<Block['type'], Block> = {
  heading: { type: 'heading', text: 'Heading' },
  text: { type: 'text', text: '' },
  button: { type: 'button', label: 'Open Tempo', url: '{{app_url}}' },
  image: { type: 'image', src: 'https://', alt: '' },
  divider: { type: 'divider' },
};
const BLOCK_META: Record<Block['type'], { label: string; icon: React.ReactNode }> = {
  heading: { label: 'Heading', icon: <Heading className="h-4 w-4" /> },
  text: { label: 'Text', icon: <Type className="h-4 w-4" /> },
  button: { label: 'Button', icon: <MousePointerClick className="h-4 w-4" /> },
  image: { label: 'Image', icon: <ImageIcon className="h-4 w-4" /> },
  divider: { label: 'Divider', icon: <Minus className="h-4 w-4" /> },
};

function statusOf(t: EmailTemplate): { label: string; tone: 'good' | 'neutral' | 'warn' | 'info' } {
  if (t.archived_at) return { label: 'Archived', tone: 'neutral' };
  if (t.needs_approval) return { label: 'Needs approval', tone: 'warn' };
  return t.is_active ? { label: 'On', tone: 'good' } : { label: 'Off', tone: 'neutral' };
}

/** Phase 40.9 — marketing templates, built from blocks inside the shared layout. */
export function TemplatesClient() {
  const confirm = useConfirm();
  const [filter, setFilter] = React.useState<'all' | 'active' | 'off' | 'archived'>('all');
  const list = useApi<EmailTemplate[]>(filter === 'archived' ? 'admin/templates?archived=1' : 'admin/templates');
  const preview = usePreview();
  const [q, setQ] = React.useState('');
  const [editing, setEditing] = React.useState<EmailTemplate | 'new' | null>(null);

  const rows = (list.data ?? []).filter((t) =>
    (filter === 'all' || (filter === 'archived' ? !!t.archived_at : filter === 'active' ? t.is_active && !t.archived_at : !t.is_active && !t.archived_at)) &&
    (!q || `${t.name} ${t.subject} ${t.description ?? ''}`.toLowerCase().includes(q.toLowerCase())));

  async function showPreview(t: EmailTemplate) {
    try {
      const r = await apiPost<{ subject: string; html: string; text: string; archived: boolean }>(`admin/templates/${t.id}/preview`, { vars: {} });
      preview.show(r.subject, r.html, t.archived_at ? undefined : t, r.archived ? undefined : r.text);
    } catch (e) { toast.error('Preview failed', { description: errMsg(e) }); }
  }

  async function sendTest(t: EmailTemplate) {
    try {
      const r = await apiPost<{ status: string; to: string; error?: string }>(`admin/templates/${t.id}/test`);
      if (r.status === 'sent') toast.success('Test sent', { description: `Check ${r.to}.` });
      else toast.error('Test not sent', { description: r.error ?? r.status });
    } catch (e) { toast.error('Test not sent', { description: errMsg(e) }); }
  }

  function toggle(t: EmailTemplate) {
    const off = t.is_active;
    confirm({
      title: off ? `Turn off ${t.name}?` : `Turn on ${t.name}?`,
      description: off ? 'Campaigns and journeys that use it stop sending it.' : 'It can be picked for campaigns and journeys again.',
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
          <p className="truncate text-[13px] font-semibold text-foreground">{t.name}</p>
          <p className="max-w-[340px] truncate text-[12px] text-muted-foreground">{t.subject}</p>
        </div>
      ),
    },
    { key: 'cat', header: 'Type', hideBelow: 'lg', cell: (t) => <span className="text-[13px] text-muted-foreground">{t.archived_at ? 'Old layout' : CATEGORY_LABELS[t.category] ?? t.category}</span> },
    { key: 'updated', header: 'Updated', hideBelow: 'md', cell: (t) => <span className="text-muted-foreground">{date(t.updated_at)} · v{t.version}</span> },
    { key: 'status', header: 'Status', cell: (t) => { const s = statusOf(t); return <Pill tone={s.tone} dot>{s.label}</Pill>; } },
    {
      key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right', width: '56px',
      cell: (t) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" aria-label={`Actions for ${t.name}`} onClick={(e) => e.stopPropagation()}><MoreHorizontal className="h-4 w-4" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem onSelect={() => void showPreview(t)}><Eye className="h-4 w-4" />Preview</DropdownMenuItem>
            {!t.archived_at ? <>
              <DropdownMenuItem onSelect={() => setEditing(t)}><Pencil className="h-4 w-4" />Edit</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void sendTest(t)}><Send className="h-4 w-4" />Send test to me</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => toggle(t)}><Power className="h-4 w-4" />{t.is_active ? 'Turn off' : 'Turn on'}</DropdownMenuItem>
            </> : null}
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
        description="Marketing emails for campaigns and journeys. Built from simple blocks inside the shared Tempo layout, so every email looks right. Account emails (receipts, invoices, dunning) live under Email previews."
        actions={<><RefreshButton onClick={list.reload} loading={list.loading} /><Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" />New template</Button></>} />
      <Panel flush>
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <Segmented label="Status" value={filter} onChange={setFilter} options={[
            { value: 'all', label: 'All' }, { value: 'active', label: 'On' }, { value: 'off', label: 'Off' }, { value: 'archived', label: 'Archived' },
          ]} />
          <SearchInput value={q} onChange={setQ} placeholder="Name or subject" />
        </div>
        <DataTable columns={columns} rows={list.data ? rows : undefined} rowKey={(t) => t.id} loading={list.loading} error={list.error} onRetry={list.reload}
          onRowClick={(t) => (t.archived_at ? void showPreview(t) : setEditing(t))}
          empty={<Empty icon={<Mail />} title={filter === 'archived' ? 'No archived templates' : 'No templates'} description="Create a template to use in campaigns and journeys."
            action={<Button size="sm" onClick={() => setEditing('new')}><Plus className="h-4 w-4" />New template</Button>} />} />
      </Panel>

      <TemplateEditor target={editing} onClose={() => setEditing(null)} onSaved={() => { void list.reload(); }} onTest={sendTest} />
      <EmailPreview open={preview.state.open} onOpenChange={preview.setOpen} subject={preview.state.subject} html={preview.state.html} text={preview.state.text}
        onEdit={preview.state.template ? () => { preview.setOpen(false); setEditing(preview.state.template!); } : undefined} />
    </Page>
  );
}

function TemplateEditor({
  target, onClose, onSaved, onTest,
}: { target: EmailTemplate | 'new' | null; onClose: () => void; onSaved: () => void; onTest: (t: EmailTemplate) => Promise<void> }) {
  const editing = target && target !== 'new' ? target : null;
  const [form, setForm] = React.useState<Form>(EMPTY);
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [render, setRender] = React.useState<{ subject: string; html: string; text: string } | null>(null);
  const [renderErr, setRenderErr] = React.useState<string | null>(null);
  const [width, setWidth] = React.useState<FrameWidth>('desktop');
  const [dark, setDark] = React.useState(false);
  const [mode, setMode] = React.useState<'html' | 'text'>('html');

  React.useEffect(() => {
    if (!target) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the form when the sheet opens
    setForm(editing ? {
      name: editing.name, description: editing.description ?? '', subject: editing.subject, preview: editing.preview ?? '',
      category: editing.category, from_email: editing.from_email ?? 'hello@gettempo.ca', from_name: editing.from_name ?? 'Tempo Books',
      blocks: editing.blocks ?? [],
    } : EMPTY);
  }, [target, editing]);

  // Live preview of the unsaved content (debounced).
  React.useEffect(() => {
    if (!target) return;
    const id = setTimeout(async () => {
      try {
        const r = await apiPost<{ subject: string; html: string; text: string }>('admin/templates/preview', { subject: form.subject, preview: form.preview, blocks: form.blocks });
        setRender(r);
        setRenderErr(null);
      } catch (e) { setRenderErr(errMsg(e)); }
    }, 400);
    return () => clearTimeout(id);
  }, [target, form.subject, form.preview, form.blocks]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setBlock = (i: number, b: Block) => set('blocks', form.blocks.map((x, j) => (j === i ? b : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= form.blocks.length) return;
    const next = [...form.blocks];
    [next[i], next[j]] = [next[j], next[i]];
    set('blocks', next);
  };

  async function save() {
    if (!form.subject.trim()) { toast.error('Subject is required'); return; }
    if (!editing && !/^[a-z0-9_]{3,80}$/.test(form.name.trim())) { toast.error('Name: 3-80 lowercase letters, numbers or underscores'); return; }
    setSaving(true);
    const payload = {
      description: form.description.trim(), subject: form.subject.trim(), preview: form.preview.trim(), category: form.category,
      from_email: form.from_email.trim(), from_name: form.from_name.trim(), blocks: form.blocks,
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

  async function approve() {
    if (!editing) return;
    try {
      await apiPost(`admin/templates/${editing.id}/approve`);
      toast.success('Copy approved');
      onSaved();
      onClose();
    } catch (e) { toast.error('Could not approve', { description: errMsg(e) }); }
  }

  return (
    <Sheet open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="w-full sm:max-w-[1180px]">
        <SheetHeader>
          <SheetTitle>{editing ? `Edit ${editing.name}` : 'New template'}</SheetTitle>
          <SheetDescription>
            Use {'{{first_name}}'} and other variables anywhere. In text, **bold** and [link text](https://...) work. The unsubscribe footer and business address are added for you.
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            {editing?.needs_approval ? (
              <div className="rounded-lg border border-border bg-warning-light p-3 text-[13px] text-warning">This copy was drafted by AI and has not been approved. Journeys and campaigns won’t send it until a person approves it.</div>
            ) : null}
            {!editing ? (
              <Field label="Name" required hint="Short and unique, for example spring_promo. It can't change later.">
                <input value={form.name} onChange={(e) => set('name', e.target.value)} className={inputCls} />
              </Field>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Type" hint="Decides which unsubscribe choice applies.">
                <SelectField label="Type" value={form.category} onChange={(v) => set('category', v as TemplateCategory)} className="w-full"
                  options={(Object.keys(CATEGORY_LABELS) as TemplateCategory[]).map((k) => ({ value: k, label: CATEGORY_LABELS[k] }))} />
              </Field>
              <Field label="Description"><input value={form.description} onChange={(e) => set('description', e.target.value)} className={inputCls} /></Field>
              <Field label="From name"><input value={form.from_name} onChange={(e) => set('from_name', e.target.value)} className={inputCls} /></Field>
              <Field label="From email"><input value={form.from_email} onChange={(e) => set('from_email', e.target.value)} className={inputCls} type="email" /></Field>
            </div>
            <Field label="Subject" required><input value={form.subject} onChange={(e) => set('subject', e.target.value)} className={inputCls} /></Field>
            <Field label="Preview line" hint="The grey line inboxes show after the subject."><input value={form.preview} onChange={(e) => set('preview', e.target.value)} className={inputCls} /></Field>

            <div className="flex flex-col gap-3">
              <p className="text-[13px] font-medium text-foreground">Content</p>
              {form.blocks.map((b, i) => (
                <div key={i} className="rounded-lg border border-border bg-card p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{BLOCK_META[b.type].icon}{BLOCK_META[b.type].label}</span>
                    <span className="flex gap-1">
                      <Button variant="ghost" size="sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="sm" aria-label="Move down" disabled={i === form.blocks.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="sm" aria-label="Remove block" onClick={() => set('blocks', form.blocks.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                    </span>
                  </div>
                  <BlockFields block={b} onChange={(nb) => setBlock(i, nb)} />
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {(Object.keys(NEW_BLOCK) as Block['type'][]).map((t) => (
                  <Button key={t} variant="outline" size="sm" onClick={() => set('blocks', [...form.blocks, { ...NEW_BLOCK[t] }])}>{BLOCK_META[t].icon}{BLOCK_META[t].label}</Button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-0 xl:self-start">
            <PreviewControls width={width} setWidth={setWidth} dark={dark} setDark={setDark} mode={mode} setMode={setMode} />
            <p className="truncate text-[13px]"><span className="text-muted-foreground">Subject: </span><span className="font-medium text-foreground">{render?.subject || '(no subject)'}</span></p>
            <div className="rounded-lg bg-muted/40 p-3">
              {renderErr ? <p className="p-4 text-[13px] text-danger">{renderErr}</p>
                : !render ? <div className="skeleton h-[65dvh] w-full" />
                : mode === 'text' ? <PlainText text={render.text} /> : <EmailFrame html={render.html} width={width} dark={dark} />}
            </div>
          </div>
        </SheetBody>
        <SheetFooter className="flex-row flex-wrap justify-between gap-2">
          <div className="flex gap-2">
            {editing ? (
              <Button variant="outline" disabled={testing} onClick={async () => { setTesting(true); await onTest(editing); setTesting(false); }}>
                {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Send saved version to me
              </Button>
            ) : null}
            {editing?.needs_approval ? <Button variant="outline" onClick={approve}><CheckCircle2 className="h-4 w-4" />Approve copy</Button> : null}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{editing ? 'Save' : 'Create'}</Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function BlockFields({ block, onChange }: { block: Block; onChange: (b: Block) => void }) {
  switch (block.type) {
    case 'heading':
      return (
        <div className="flex gap-2">
          <input value={block.text} onChange={(e) => onChange({ ...block, text: e.target.value })} className={inputCls} aria-label="Heading text" />
          <SelectField label="Size" value={String(block.level ?? 1)} onChange={(v) => onChange({ ...block, level: v === '2' ? 2 : 1 })}
            options={[{ value: '1', label: 'Large' }, { value: '2', label: 'Small' }]} />
        </div>
      );
    case 'text':
      return <textarea value={block.text} onChange={(e) => onChange({ ...block, text: e.target.value })} rows={5} className={textareaCls} aria-label="Text" placeholder="Blank line = new paragraph" />;
    case 'button':
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={block.label} onChange={(e) => onChange({ ...block, label: e.target.value })} className={inputCls} aria-label="Button label" placeholder="Label" />
          <input value={block.url} onChange={(e) => onChange({ ...block, url: e.target.value })} className={inputCls} aria-label="Button link" placeholder="https://... or {{app_url}}/..." />
        </div>
      );
    case 'image':
      return (
        <div className="grid gap-2">
          <input value={block.src} onChange={(e) => onChange({ ...block, src: e.target.value })} className={inputCls} aria-label="Image link" placeholder="https://... (image)" />
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={block.alt} onChange={(e) => onChange({ ...block, alt: e.target.value })} className={inputCls} aria-label="Image description" placeholder="Describe the image" />
            <input value={block.href ?? ''} onChange={(e) => onChange({ ...block, href: e.target.value || undefined })} className={inputCls} aria-label="Image link target" placeholder="Link when clicked (optional)" />
          </div>
        </div>
      );
    case 'divider':
      return <p className="text-[12px] text-muted-foreground">A thin line between sections.</p>;
    default:
      return null;
  }
}
