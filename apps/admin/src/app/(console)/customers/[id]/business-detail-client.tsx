'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, Eye, Gift, Loader2, Mail, Send, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@tempo/ui/dialog';
import { apiPost, useApi } from '@/lib/api';
import { ago, count, date, dateTime, money, titleCase } from '@/lib/format';
import { stripeUrl } from '@/lib/types';
import { useConfirm } from '@/components/confirm';
import { SetupPanel } from '@/components/setup-panel';
import type { SetupProgress } from '@tempo/core';
import {
  Avatar, CopyText, ErrorState, Field, KeyValues, NameCell, Page, Panel, Pill, PlanPill, StatusPill, inputCls,
} from '@/components/kit';

interface Detail {
  business: {
    id: string; name: string; legal_name: string | null; mode: string; country: string; currency_code: string;
    fiscal_year_end: string | null; province_code: string | null; hst_registration_number: string | null;
    hst_reporting_frequency: string | null; clerk_org_id: string | null; settings: Record<string, any> | null;
    created_at: string; updated_at: string; deleted_at: string | null;
  };
  subscription: {
    plan: string; status: string; billing_cycle: string; is_comp: boolean; comp_note: string | null;
    monthly_amount_cents: number | null; customer_email: string | null; current_period_end: string | null;
    cancel_at_period_end: boolean; scheduled_plan: string | null; scheduled_change_at: string | null;
    past_due_since: string | null; read_only_since: string | null; stripe_customer_id: string | null;
    stripe_subscription_id: string | null; created_at: string;
  } | null;
  counts: { accounts: number; transactions: number; pending: number; journal_entries: number; bank_connections: number; invoices: number };
  team: { id: string; email: string; role: string; status: string; invited_at: string | null; accepted_at: string | null; access_expires_at: string | null }[];
  members: { user_id: string; name: string; email: string | null; role: string; joined_at: string | null }[];
  autopilot: { mode?: string; paused_reason?: string | null; paused_at?: string | null } | null;
  setup?: SetupProgress | null;
  stripe_mode: 'test' | 'live';
}

/**
 * Phase 40.7 — read-only business view. The only actions are the comp /
 * ambassador switch and resending a pending team invite. No impersonation.
 */
export function BusinessDetailClient({ id }: { id: string }) {
  const q = useApi<Detail>(`admin/console/businesses/${id}`);
  const confirm = useConfirm();
  const [compOpen, setCompOpen] = React.useState(false);

  if (q.error) return <Page><BackLink /><Panel><ErrorState message={q.error} onRetry={q.reload} /></Panel></Page>;
  const d = q.data;
  if (!d) return <Page><BackLink /><div className="skeleton mb-8 h-10 w-72" /><div className="grid gap-6 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-48" />)}</div></Page>;

  const b = d.business;
  const s = d.subscription;
  const settings = b.settings ?? {};

  function resend(memberId: string, email: string) {
    confirm(
      { title: 'Resend this invite?', description: `A new invite email goes to ${email}. The old link stops working.`, confirmLabel: 'Resend invite' },
      async () => {
        try {
          await apiPost(`admin/console/businesses/${id}/team/${memberId}/resend`);
          toast.success('Invite sent again', { description: email });
          await q.reload();
        } catch (e) {
          toast.error('Could not resend', { description: e instanceof Error ? e.message : undefined });
        }
      },
    );
  }

  return (
    <Page>
      <BackLink />
      <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={b.name} size={48} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-[24px] font-semibold tracking-[-0.02em] text-foreground">{b.name}</h1>
              <PlanPill plan={s?.plan} />
              <StatusPill status={s?.status} comp={s?.is_comp} />
              {b.deleted_at ? <Pill tone="bad">Deleted</Pill> : null}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
              <span>{titleCase(b.mode)} mode</span>
              <span>Joined {date(b.created_at)}</span>
              <CopyText value={b.id} label={`ID ${b.id.slice(0, 8)}…`} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="info"><Eye className="h-3 w-3" />Read-only view</Pill>
          {s?.stripe_customer_id ? (
            <Button variant="outline" size="sm" asChild>
              <a href={stripeUrl(d.stripe_mode, 'customers', s.stripe_customer_id)} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" />Stripe</a>
            </Button>
          ) : null}
          <Button size="sm" onClick={() => setCompOpen(true)}><Gift className="h-3.5 w-3.5" />{s?.is_comp ? 'Comp settings' : 'Make comp'}</Button>
        </div>
      </header>

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {([
          ['Transactions', d.counts.transactions], ['Waiting for review', d.counts.pending], ['Journal entries', d.counts.journal_entries],
          ['Accounts', d.counts.accounts], ['Bank connections', d.counts.bank_connections], ['Invoices', d.counts.invoices],
        ] as const).map(([label, v]) => (
          <div key={label} className="rounded-xl border border-border bg-card px-4 py-3.5 shadow-card">
            <p className="text-[12px] text-muted-foreground">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{count(v)}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="flex flex-col gap-6 xl:col-span-2">
          <Panel title="Subscription">
            {s ? (
              <KeyValues columns={3} items={[
                { label: 'Plan', value: <span className="capitalize">{s.plan} · {s.billing_cycle}</span> },
                { label: 'Status', value: <StatusPill status={s.status} comp={s.is_comp} /> },
                { label: 'MRR', value: s.is_comp ? 'Comp (no charge)' : money(s.monthly_amount_cents, true) },
                { label: 'Billing email', value: s.customer_email ?? '—' },
                { label: s.cancel_at_period_end ? 'Ends' : 'Renews', value: date(s.current_period_end) },
                { label: 'Booked change', value: s.scheduled_plan ? <span className="capitalize">{s.scheduled_plan} on {date(s.scheduled_change_at)}</span> : 'None' },
                { label: 'Past due since', value: s.past_due_since ? dateTime(s.past_due_since) : '—' },
                { label: 'Read only since', value: s.read_only_since ? dateTime(s.read_only_since) : '—' },
                { label: 'Comp note', value: s.comp_note ?? '—' },
                { label: 'Stripe customer', value: s.stripe_customer_id ? <CopyText value={s.stripe_customer_id} /> : '—' },
                { label: 'Stripe subscription', value: s.stripe_subscription_id ? <CopyText value={s.stripe_subscription_id} /> : '—' },
              ]} />
            ) : <p className="text-sm text-muted-foreground">No subscription yet. This business has not finished checkout.</p>}
          </Panel>

          <Panel title="People" description="Members of the business's Clerk organisation and its invited team" flush>
            {d.members.length === 0 && d.team.length === 0 ? (
              <p className="px-5 py-8 text-center text-[13px] text-muted-foreground"><Users className="mx-auto mb-2 h-5 w-5" />No members found.</p>
            ) : (
              <ul className="divide-y divide-border">
                {d.members.map((m) => (
                  <li key={m.user_id} className="flex items-center gap-4 px-5 py-3.5">
                    <NameCell leading={<Avatar name={m.name} />} title={<Link href={`/customers/users/${m.user_id}`} className="hover:underline">{m.name}</Link>} sub={m.email ?? undefined} />
                    <div className="ml-auto flex items-center gap-3">
                      <Pill>{m.role.replace('org:', '')}</Pill>
                      <span className="hidden text-[12px] text-muted-foreground sm:inline">Joined {date(m.joined_at)}</span>
                    </div>
                  </li>
                ))}
                {d.team.filter((t) => t.status !== 'active' || !d.members.some((m) => m.email === t.email)).map((t) => (
                  <li key={t.id} className="flex items-center gap-4 px-5 py-3.5">
                    <NameCell leading={<span className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground"><Mail className="h-4 w-4" /></span>}
                      title={t.email} sub={`${titleCase(t.role)} · invited ${ago(t.invited_at)}`} />
                    <div className="ml-auto flex items-center gap-3">
                      <StatusPill status={t.status} />
                      {t.status === 'pending' ? (
                        <Button variant="outline" size="sm" onClick={() => resend(t.id, t.email)}><Send className="h-3.5 w-3.5" />Resend</Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="flex flex-col gap-6">
          <SetupPanel setup={d.setup ?? null} />
          <Panel title="Business settings" description="As the owner set them">
            <KeyValues columns={1} items={[
              { label: 'Legal name', value: b.legal_name ?? '—' },
              { label: 'Province', value: b.province_code ?? '—' },
              { label: 'HST/GST number', value: b.hst_registration_number ?? 'Not registered' },
              { label: 'HST filing', value: titleCase(b.hst_reporting_frequency) },
              { label: 'Fiscal year end', value: date(b.fiscal_year_end) },
              { label: 'Currency', value: `${b.currency_code} · ${b.country}` },
              { label: 'Clerk org', value: b.clerk_org_id ? <CopyText value={b.clerk_org_id} /> : '—' },
            ]} />
          </Panel>
          <Panel title="Autopilot">
            <KeyValues columns={1} items={[
              { label: 'Mode', value: titleCase(d.autopilot?.mode ?? 'auto') },
              { label: 'Dropped to Suggest', value: d.autopilot?.paused_reason ? <span className="text-warning">{d.autopilot.paused_reason} ({ago(d.autopilot.paused_at)})</span> : 'No' },
            ]} />
          </Panel>
          <details className="group rounded-xl border border-border bg-card shadow-card">
            <summary className="cursor-pointer list-none px-5 py-4 text-[15px] font-semibold text-foreground">
              All settings <span className="ml-1 text-[12px] font-normal text-muted-foreground">(raw, read only)</span>
            </summary>
            <pre className="max-h-96 overflow-auto border-t border-border px-5 py-4 font-mono text-[12px] leading-relaxed text-muted-foreground">{JSON.stringify(settings, null, 2)}</pre>
          </details>
        </div>
      </div>

      <CompDialog open={compOpen} onOpenChange={setCompOpen} businessId={id} name={b.name} current={s} onDone={q.reload} />
    </Page>
  );
}

function BackLink() {
  return (
    <Link href="/customers" className="mb-6 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground">
      <ArrowLeft className="h-4 w-4" />Businesses
    </Link>
  );
}

/** Comp / ambassador switch (Phase 40.3 endpoint, now with a confirmation). */
function CompDialog({
  open, onOpenChange, businessId, name, current, onDone,
}: { open: boolean; onOpenChange: (o: boolean) => void; businessId: string; name: string; current: Detail['subscription']; onDone: () => void }) {
  const confirm = useConfirm();
  const [plan, setPlan] = React.useState(current?.plan ?? 'pro');
  const [note, setNote] = React.useState(current?.comp_note ?? 'Ambassador');
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) { setPlan(current?.plan ?? 'pro'); setNote(current?.comp_note ?? 'Ambassador'); }
  }, [open, current]);

  async function save(enabled: boolean) {
    setBusy(true);
    try {
      await apiPost(`admin/businesses/${businessId}/comp`, { plan, enabled, note: note.trim() || undefined });
      toast.success(enabled ? 'Comp plan saved' : 'Comp plan turned off', { description: name });
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast.error('Could not save', { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Complimentary plan</DialogTitle>
          <DialogDescription>Gives {name} a plan with no Stripe charge, for ambassadors and partners. Billing jobs never mark comp accounts past due.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Plan">
            <select value={plan} onChange={(e) => setPlan(e.target.value)} className={inputCls}>
              <option value="basic">Basic</option><option value="pro">Pro</option><option value="business">Business</option>
            </select>
          </Field>
          <Field label="Note" hint="Why this account is free. Shown to admins only.">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} className={inputCls} />
          </Field>
        </div>
        <DialogFooter className="sm:justify-between">
          {current?.is_comp ? (
            <Button variant="ghost" className="text-danger hover:text-danger" disabled={busy}
              onClick={() => confirm({
                title: 'Turn off the comp plan?', destructive: true, confirmLabel: 'Turn off',
                description: `${name} becomes read only until the owner picks a paid plan. Their data is kept.`,
              }, () => save(false))}>
              Turn off comp
            </Button>
          ) : <span />}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
            <Button disabled={busy}
              onClick={() => confirm({
                title: current?.is_comp ? 'Update the comp plan?' : 'Give this business a comp plan?',
                confirmLabel: 'Save comp plan',
                details: [{ label: 'Business', value: name }, { label: 'Plan', value: <span className="capitalize">{plan}</span> }, { label: 'Charge', value: 'None' }],
              }, () => save(true))}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
