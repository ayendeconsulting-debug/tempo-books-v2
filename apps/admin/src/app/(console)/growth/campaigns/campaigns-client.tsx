'use client';

import * as React from 'react';
import { Ban, Megaphone, Plus, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { apiPost, useApi } from '@/lib/api';
import { count, date, dateTime } from '@/lib/format';
import { useConfirm } from '@/components/confirm';
import { type Column, DataTable, Empty, Page, PageTitle, Panel, Pill, RefreshButton, Segmented } from '@/components/kit';
import { type Campaign, type CampaignRecipient, type EmailTemplate, type SegmentInfo, CampaignStatusPill, errMsg } from '../shared';
import { CampaignWizard } from './campaign-wizard';

/** Phase 40.7 — email campaigns. Every send asks the admin to type "send". */
export function CampaignsClient() {
  const confirm = useConfirm();
  const list = useApi<Campaign[]>('admin/campaigns');
  const templates = useApi<EmailTemplate[]>('admin/templates');
  const segments = useApi<SegmentInfo[]>('admin/segments');
  const [filter, setFilter] = React.useState<'all' | 'draft' | 'scheduled' | 'sent'>('all');
  const [open, setOpen] = React.useState<string | null>(null);
  const [wizard, setWizard] = React.useState(false);

  const segLabel = (k: string) => segments.data?.find((s) => s.key === k)?.label ?? k;
  const rows = (list.data ?? []).filter((c) => filter === 'all' || c.status === filter);

  function send(c: Campaign) {
    const seg = segments.data?.find((s) => s.key === c.segment_key);
    confirm({
      title: `Send ${c.name} now?`, typeToConfirm: 'send', confirmLabel: 'Send emails',
      description: 'Emails go out right away and cannot be recalled.',
      details: [
        { label: 'Audience', value: segLabel(c.segment_key) },
        { label: 'Recipients', value: c.recipient_count ? count(c.recipient_count) : seg ? `about ${count(seg.count)}` : '—' },
        { label: 'Template', value: <span className="font-mono text-[12px]">{c.template?.name ?? '—'}</span> },
      ],
    }, async () => {
      try {
        await apiPost(`admin/campaigns/${c.id}/send`);
        toast.success('Campaign is sending', { description: c.name });
        await list.reload();
      } catch (e) { toast.error('Could not send', { description: errMsg(e) }); }
    });
  }

  function cancel(c: Campaign) {
    confirm({ title: `Cancel ${c.name}?`, destructive: true, confirmLabel: 'Cancel campaign', description: c.status === 'scheduled' ? `It was booked for ${dateTime(c.scheduled_at)}. Nothing will be sent.` : 'The draft is kept but can no longer be sent.' },
      async () => {
        try {
          await apiPost(`admin/campaigns/${c.id}/cancel`);
          list.setData((d) => (d ?? []).map((x) => (x.id === c.id ? { ...x, status: 'cancelled' } : x)));
          toast.success('Campaign cancelled');
        } catch (e) { toast.error('Could not cancel', { description: errMsg(e) }); }
      });
  }

  const columns: Column<Campaign>[] = [
    { key: 'name', header: 'Campaign', cell: (c) => <div className="min-w-0"><p className="truncate font-medium text-foreground">{c.name}</p><p className="text-[12px] text-muted-foreground">Created {date(c.created_at)}</p></div> },
    { key: 'segment', header: 'Audience', hideBelow: 'md', cell: (c) => <span className="text-[13px] text-muted-foreground">{segLabel(c.segment_key)}</span> },
    { key: 'template', header: 'Template', hideBelow: 'xl', cell: (c) => <span className="font-mono text-[12px] text-muted-foreground">{c.template?.name ?? '—'}</span> },
    { key: 'status', header: 'Status', cell: (c) => <span className="flex flex-col items-start gap-1"><CampaignStatusPill status={c.status} />{c.status === 'scheduled' && c.scheduled_at ? <span className="text-[11px] text-muted-foreground">{dateTime(c.scheduled_at)}</span> : null}</span> },
    { key: 'count', header: 'Recipients', align: 'right', hideBelow: 'sm', cell: (c) => (c.recipient_count ? count(c.recipient_count) : <span className="text-muted-foreground">—</span>) },
    {
      key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right',
      cell: (c) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {c.status === 'draft' ? <Button size="sm" variant="outline" onClick={() => send(c)}><Send className="h-3.5 w-3.5" />Send</Button> : null}
          {c.status === 'draft' || c.status === 'scheduled' ? <Button size="sm" variant="ghost" aria-label={`Cancel ${c.name}`} className="text-muted-foreground hover:text-danger" onClick={() => cancel(c)}><Ban className="h-4 w-4" /></Button> : null}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageTitle eyebrow="Growth" title="Campaigns"
        description="One-off emails to a group of customers or leads. Open a campaign to see who it went to."
        actions={<><RefreshButton onClick={list.reload} loading={list.loading} /><Button onClick={() => setWizard(true)}><Plus className="h-4 w-4" />New campaign</Button></>} />
      <Panel flush>
        <div className="border-b border-border px-5 py-4">
          <Segmented label="Status" value={filter} onChange={setFilter} options={[
            { value: 'all', label: 'All' }, { value: 'draft', label: 'Drafts' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'sent', label: 'Sent' },
          ]} />
        </div>
        <DataTable columns={columns} rows={list.data ? rows : undefined} rowKey={(c) => c.id} loading={list.loading} error={list.error} onRetry={list.reload}
          onRowClick={(c) => setOpen((o) => (o === c.id ? null : c.id))}
          expanded={(c) => (open === c.id ? <Recipients id={c.id} /> : null)}
          empty={<Empty icon={<Megaphone />} title="No campaigns yet" description="Send an email to a segment in a few steps."
            action={<Button size="sm" onClick={() => setWizard(true)}><Plus className="h-4 w-4" />New campaign</Button>} />} />
      </Panel>
      <CampaignWizard open={wizard} onOpenChange={setWizard} templates={templates.data ?? []} segments={segments.data ?? []} segmentsLoading={segments.loading}
        onCreated={() => { void list.reload(); }} />
    </Page>
  );
}

function Recipients({ id }: { id: string }) {
  const r = useApi<CampaignRecipient[]>(`admin/campaigns/${id}/recipients`);
  if (r.loading && !r.data) return <div className="skeleton h-20" />;
  if (r.error) return <p className="text-[13px] text-danger">{r.error}</p>;
  const list = r.data ?? [];
  const sent = list.filter((x) => x.status === 'sent').length;
  const failed = list.filter((x) => x.status === 'failed').length;
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2.5 text-[12px] text-muted-foreground">
        <span className="font-semibold uppercase tracking-[0.06em]">Recipients ({list.length})</span>
        <span>{sent} sent</span>{failed ? <span className="text-danger">{failed} failed</span> : null}
      </div>
      {list.length === 0 ? <p className="px-4 py-4 text-[13px] text-muted-foreground">No recipients yet. They are added when the campaign sends.</p> : (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto">
          {list.map((x) => (
            <li key={x.id} className="flex items-center gap-3 px-4 py-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate text-foreground">{x.email}</span>
              <span className="hidden max-w-[180px] truncate text-muted-foreground md:inline">{x.business_name}</span>
              {x.error_message ? <span className="hidden max-w-[220px] truncate text-[12px] text-danger lg:inline" title={x.error_message}>{x.error_message}</span> : null}
              <Pill tone={x.status === 'sent' ? 'good' : x.status === 'failed' ? 'bad' : 'neutral'}>{x.status}</Pill>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
