'use client';

import * as React from 'react';
import { CheckCircle2, KeyRound, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { apiDelete, apiPost, api, useApi } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useConfirm } from '@/components/confirm';
import { CopyText, ErrorState, Page, PageTitle, Panel, Pill, RefreshButton, inputCls } from '@/components/kit';
import { Switch, errMsg } from '../shared';

interface IntegrationRow {
  key: string; label: string; group: string; kind: 'secret' | 'toggle' | 'number' | 'text'; help: string;
  generated?: boolean; configured: boolean; source: 'admin' | 'env' | null; last4: string | null;
  value: string | null; updated_at: string | null;
}

const GROUP_HELP: Record<string, string> = {
  Resend: 'Delivery results (opens, clicks, bounces) for every email.',
  'Inbound leads': 'Any form tool, Zapier or website can post leads here.',
  HubSpot: 'Bring new HubSpot contacts in as leads; optionally write status back.',
  Apollo: 'Lead enrichment and small, CASL-limited cold outreach.',
};

/** Phase 40.9 C — keys are stored encrypted; once saved they are never shown again (only the last 4 characters). */
export function IntegrationsClient({ apiBase }: { apiBase: string }) {
  const list = useApi<IntegrationRow[]>('admin/integrations');
  const groups = React.useMemo(() => {
    const m = new Map<string, IntegrationRow[]>();
    for (const r of list.data ?? []) m.set(r.group, [...(m.get(r.group) ?? []), r]);
    return [...m.entries()];
  }, [list.data]);

  return (
    <Page>
      <PageTitle eyebrow="Growth" title="Integrations"
        description="Paste keys here instead of Railway. They are encrypted before they are saved and are never shown again."
        actions={<RefreshButton onClick={list.reload} loading={list.loading} />} />
      {list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      <div className="flex flex-col gap-6">
        {groups.map(([group, rows]) => (
          <Panel key={group} title={group} description={GROUP_HELP[group]} bodyClassName="flex flex-col divide-y divide-border p-0">
            {group === 'Inbound leads' ? (
              <div className="px-5 py-4 text-[13px] text-muted-foreground">
                <p>POST JSON to <span className="font-mono text-foreground">{apiBase || 'https://<your API address>'}/public/leads/inbound</span> with the header <span className="font-mono text-foreground">X-Tempo-Secret</span>.</p>
                <p className="mt-1">Fields: email (required), first_name, last_name or name, company, title, phone, message, source, utm_source, utm_medium, utm_campaign, marketing_consent (true only if they ticked a box).</p>
              </div>
            ) : null}
            {rows.map((r) => <Row key={r.key} row={r} onChanged={list.reload} />)}
            {group === 'HubSpot' ? <HubSpotSync /> : null}
          </Panel>
        ))}
      </div>
    </Page>
  );
}

function Row({ row: r, onChanged }: { row: IntegrationRow; onChanged: () => Promise<void> }) {
  const confirm = useConfirm();
  const [value, setValue] = React.useState(r.kind === 'secret' ? '' : r.value ?? '');
  const [busy, setBusy] = React.useState(false);
  const [shown, setShown] = React.useState<string | null>(null);
  React.useEffect(() => { if (r.kind !== 'secret') setValue(r.value ?? ''); }, [r.kind, r.value]);

  async function save(v: string | boolean) {
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; message: string }>(`admin/integrations/${r.key}`, { method: 'PUT', body: { value: v } });
      if (res.ok) toast.success(res.message); else toast.error('Saved, but the connection test failed', { description: res.message });
      if (r.kind === 'secret') setValue('');
      await onChanged();
    } catch (e) { toast.error('Could not save', { description: errMsg(e) }); }
    finally { setBusy(false); }
  }

  function generate() {
    confirm({ title: r.configured ? 'Replace the inbound secret?' : 'Create the inbound secret?', confirmLabel: r.configured ? 'Replace' : 'Create', destructive: r.configured,
      description: r.configured ? 'Anything still using the old secret stops working until you update it.' : 'You will see it once. Copy it into your form tool.' },
    async () => {
      try {
        const res = await apiPost<{ secret: string }>(`admin/integrations/${r.key}/generate`);
        setShown(res.secret);
        await onChanged();
      } catch (e) { toast.error('Could not create it', { description: errMsg(e) }); }
    });
  }

  function remove() {
    confirm({ title: `Remove ${r.label}?`, destructive: true, confirmLabel: 'Remove', description: r.source === 'env' ? 'Nothing is saved here; the Railway value is used.' : 'The saved value is deleted. Anything that uses it stops working.' },
      async () => {
        try { await apiDelete(`admin/integrations/${r.key}`); toast.success('Removed'); await onChanged(); } catch (e) { toast.error('Could not remove', { description: errMsg(e) }); }
      });
  }

  return (
    <div className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 lg:max-w-md">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[14px] font-medium text-foreground">{r.label}</p>
          {r.kind === 'secret' ? (r.configured
            ? <Pill tone="good" dot>{r.source === 'env' ? 'From Railway' : `Saved, ends ${r.last4}`}</Pill>
            : <Pill>Not set</Pill>) : null}
        </div>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{r.help}</p>
        {r.updated_at && r.source === 'admin' ? <p className="mt-1 text-[12px] text-muted-foreground">Updated {dateTime(r.updated_at)}</p> : null}
        {shown ? (
          <div className="mt-3 rounded-lg border border-warning/50 bg-warning-light p-3">
            <p className="mb-2 text-[12px] font-medium text-warning">Copy it now. It will not be shown again.</p>
            <CopyText value={shown} />
          </div>
        ) : null}
      </div>
      <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center lg:w-auto lg:min-w-[380px] lg:justify-end">
        {r.kind === 'toggle' ? (
          <Switch on={r.value === 'true'} onChange={() => void save(r.value !== 'true')} label={r.label} disabled={busy} />
        ) : r.generated ? (
          <Button variant="outline" onClick={generate}><KeyRound className="h-4 w-4" />{r.configured ? 'Replace secret' : 'Create secret'}</Button>
        ) : (
          <>
            <input type={r.kind === 'secret' ? 'password' : r.kind === 'number' ? 'number' : 'text'} autoComplete="off" spellCheck={false}
              value={value} onChange={(e) => setValue(e.target.value)} aria-label={r.label}
              placeholder={r.kind === 'secret' ? (r.configured ? 'Paste a new key to replace it' : 'Paste key') : undefined}
              className={`${inputCls} flex-1`} />
            <Button onClick={() => void save(value)} disabled={busy || !String(value).trim()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Save</Button>
          </>
        )}
        {r.kind === 'secret' && r.source === 'admin' ? <Button variant="ghost" onClick={remove} className="text-muted-foreground hover:text-danger">Remove</Button> : null}
      </div>
    </div>
  );
}

function HubSpotSync() {
  const [busy, setBusy] = React.useState(false);
  async function run() {
    setBusy(true);
    try {
      const r = await apiPost<{ imported: number; skipped: number }>('admin/integrations/hubspot/sync');
      toast.success(`HubSpot: ${r.imported} imported`, { description: r.skipped ? `${r.skipped} skipped (no valid email)` : 'Runs on its own every 15 minutes while the import is on.' });
    } catch (e) { toast.error('Sync failed', { description: errMsg(e) }); }
    finally { setBusy(false); }
  }
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-4">
      <p className="text-[13px] text-muted-foreground">Runs every 15 minutes while the import is on. The first run looks back 24 hours.</p>
      <Button variant="outline" onClick={run} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Sync now</Button>
    </div>
  );
}
