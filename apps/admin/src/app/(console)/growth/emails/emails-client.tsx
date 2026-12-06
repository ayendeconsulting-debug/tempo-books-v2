'use client';

import * as React from 'react';
import { Loader2, Mail, Send } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@tempo/ui/utils';
import { Button } from '@tempo/ui/button';
import { apiPost, useApi } from '@/lib/api';
import { Empty, Page, PageTitle, Panel, Pill, SearchInput } from '@/components/kit';
import { EmailFrame, PlainText, PreviewControls, errMsg, type FrameWidth } from '../shared';

interface EmailInfo { id: string; name: string; description: string; category: 'transactional' | 'marketing' | 'internal'; audience: string; trigger: string; sampleSubject: string }
interface Rendered { id: string; subject: string; preview: string; html: string; text: string; category: string }

const CATEGORY: Record<EmailInfo['category'], { label: string; tone: 'info' | 'warn' | 'neutral' }> = {
  transactional: { label: 'Account', tone: 'info' },
  marketing: { label: 'Marketing', tone: 'warn' },
  internal: { label: 'Internal', tone: 'neutral' },
};

/** Phase 40.9 — every email Tempo sends, on the shared layout, with sample data. */
export function EmailsClient() {
  const list = useApi<EmailInfo[]>('admin/emails');
  const [q, setQ] = React.useState('');
  const [selected, setSelected] = React.useState<string | null>(null);
  const preview = useApi<Rendered>(selected ? `admin/emails/${selected}/preview` : null);
  const [width, setWidth] = React.useState<FrameWidth>('desktop');
  const [dark, setDark] = React.useState(false);
  const [mode, setMode] = React.useState<'html' | 'text'>('html');
  const [sending, setSending] = React.useState(false);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pick the first email once the list loads
    if (!selected && list.data?.length) setSelected(list.data[0].id);
  }, [list.data, selected]);

  const rows = (list.data ?? []).filter((e) => !q || `${e.name} ${e.description} ${e.trigger}`.toLowerCase().includes(q.toLowerCase()));
  const current = list.data?.find((e) => e.id === selected) ?? null;

  async function sendTest() {
    if (!selected) return;
    setSending(true);
    try {
      const r = await apiPost<{ status: string; to: string; error?: string }>(`admin/emails/${selected}/test`);
      if (r.status === 'sent') toast.success('Test sent', { description: `Check ${r.to}.` });
      else toast.error('Test not sent', { description: r.error ?? r.status });
    } catch (e) { toast.error('Test not sent', { description: errMsg(e) }); }
    finally { setSending(false); }
  }

  return (
    <Page>
      <PageTitle eyebrow="Growth" title="Email previews"
        description="Every email Tempo sends, on the one shared layout, with sample data. Send any of them to yourself to check it in your own inbox." />
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Panel flush className="lg:sticky lg:top-6 lg:self-start">
          <div className="border-b border-border p-3"><SearchInput value={q} onChange={setQ} placeholder="Find an email" /></div>
          <ul className="max-h-[40dvh] overflow-y-auto p-1.5 lg:max-h-[70dvh]">
            {list.loading ? <li className="p-4 text-[13px] text-muted-foreground">Loading…</li> : null}
            {rows.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => { setSelected(e.id); setMode('html'); }}
                  className={cn('flex w-full flex-col gap-0.5 rounded-lg px-3 py-2.5 text-left transition-colors',
                    e.id === selected ? 'bg-primary-light text-foreground' : 'hover:bg-muted/60')}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-medium">{e.name}</span>
                    <Pill tone={CATEGORY[e.category].tone}>{CATEGORY[e.category].label}</Pill>
                  </span>
                  <span className="truncate text-[12px] text-muted-foreground">{e.trigger}</span>
                </button>
              </li>
            ))}
            {!list.loading && !rows.length ? <li><Empty icon={<Mail />} title="No emails match" /></li> : null}
          </ul>
        </Panel>

        <Panel
          title={current?.name ?? 'Preview'}
          description={current ? `${current.audience} · ${current.trigger}` : undefined}
          actions={<Button size="sm" onClick={sendTest} disabled={!selected || sending}>{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Send test to me</Button>}>
          {current ? <p className="mb-3 text-[13px] text-muted-foreground">{current.description}</p> : null}
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 truncate text-[13px]"><span className="text-muted-foreground">Subject: </span><span className="font-medium text-foreground">{preview.data?.subject ?? '…'}</span></p>
            <PreviewControls width={width} setWidth={setWidth} dark={dark} setDark={setDark} mode={mode} setMode={setMode} />
          </div>
          <div className="rounded-lg bg-muted/40 p-3">
            {preview.loading || !preview.data ? (
              <div className="skeleton h-[65dvh] w-full" />
            ) : mode === 'text' ? <PlainText text={preview.data.text} /> : <EmailFrame html={preview.data.html} width={width} dark={dark} />}
          </div>
          {preview.error ? <p className="mt-3 text-[13px] text-danger">{preview.error}</p> : null}
        </Panel>
      </div>
    </Page>
  );
}
