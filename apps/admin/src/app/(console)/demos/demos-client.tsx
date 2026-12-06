'use client';

import * as React from 'react';
import Link from 'next/link';
import { Database, ExternalLink, FlaskConical, Layers, Loader2, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@tempo/ui/button';
import { apiDelete, apiPost, useApi } from '@/lib/api';
import { date, titleCase } from '@/lib/format';
import { useConfirm } from '@/components/confirm';
import {
  Avatar, CopyText, Empty, Field, NameCell, Page, PageTitle, Panel, Pill, PlanPill, RefreshButton, inputCls,
} from '@/components/kit';

interface DemoAccount { businessId: string; name: string; mode: string; plan: string | null; clerkOrgId: string | null; createdAt: string }
type Slot = 'starter' | 'pro' | 'business';

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://localhost:3006';

const SLOTS: { slot: Slot; plan: string; mode: string; defaultName: string; seeds: string }[] = [
  { slot: 'starter', plan: 'basic', mode: 'personal', defaultName: 'Maple Leaf Construction', seeds: '88 transactions, budget, goals and recurring bills' },
  { slot: 'pro', plan: 'pro', mode: 'freelancer', defaultName: 'Jordan Rivera Design', seeds: '107 transactions, mileage, invoices, HST and goals' },
  { slot: 'business', plan: 'business', mode: 'business', defaultName: 'Northgate Café', seeds: '99 transactions with HST' },
];

const SCENARIOS = [
  { value: 'business_enriched', label: 'Business, enriched (99 transactions, HST)' },
  { value: 'freelancer_enriched', label: 'Freelancer, enriched (107 transactions, mileage, invoices)' },
  { value: 'personal_6mo', label: 'Personal, 6 months (88 transactions, budget, goals)' },
  { value: 'business_6mo', label: 'Business, 6 months (older set)' },
  { value: 'freelancer_6mo', label: 'Freelancer, 6 months (older set)' },
];

function oneYearOut() {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

function errMsg(e: unknown) { return e instanceof Error ? e.message : 'Something went wrong'; }

/**
 * Phase 40.7 — create, reset and remove the Basic, Pro and Business demo
 * businesses, and seed sample data. To look inside a demo, open the customer
 * app and switch to its organisation there (no impersonation from here).
 */
export function DemosClient() {
  const confirm = useConfirm();
  const accounts = useApi<DemoAccount[]>('admin/accounts');
  const [slots, setSlots] = React.useState<Record<Slot, { orgId: string; businessName: string }>>(() => ({
    starter: { orgId: '', businessName: SLOTS[0].defaultName },
    pro: { orgId: '', businessName: SLOTS[1].defaultName },
    business: { orgId: '', businessName: SLOTS[2].defaultName },
  }));
  const [endsAt, setEndsAt] = React.useState(oneYearOut);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [seedBiz, setSeedBiz] = React.useState('');
  const [scenario, setScenario] = React.useState('business_enriched');

  const setSlot = (s: Slot, k: 'orgId' | 'businessName', v: string) => setSlots((p) => ({ ...p, [s]: { ...p[s], [k]: v } }));
  const validOrg = (v: string) => /^org_[A-Za-z0-9]+$/.test(v.trim());

  async function run<T>(key: string, fn: () => Promise<T>, ok: (r: T) => string) {
    setBusy(key);
    try {
      const r = await fn();
      toast.success(ok(r));
      void accounts.reload();
    } catch (e) {
      toast.error('That did not work', { description: errMsg(e) });
    } finally {
      setBusy(null);
    }
  }

  function provisionSuite() {
    const missing = SLOTS.filter((s) => !validOrg(slots[s.slot].orgId));
    if (missing.length) { toast.error('Add a Clerk org id (org_…) for every slot', { description: missing.map((m) => titleCase(m.plan)).join(', ') }); return; }
    confirm({
      title: 'Set up all three demo businesses?',
      description: 'Existing demos with these org ids are reset and seeded again. Their current demo data is replaced.',
      details: SLOTS.map((s) => ({ label: titleCase(s.plan), value: slots[s.slot].businessName })),
      confirmLabel: 'Set up demos',
    }, () => run('suite', () => apiPost<Record<Slot, { businessId: string; created: boolean }>>('admin/provision-demo-suite', {
      starterOrgId: slots.starter.orgId.trim(), starterBusinessName: slots.starter.businessName,
      proOrgId: slots.pro.orgId.trim(), proBusinessName: slots.pro.businessName,
      businessOrgId: slots.business.orgId.trim(), businessBusinessName: slots.business.businessName,
      trialEndsAt: endsAt,
    }), () => 'All three demo businesses are ready'));
  }

  function provisionOne(s: (typeof SLOTS)[number]) {
    const f = slots[s.slot];
    if (!validOrg(f.orgId)) { toast.error('Add a Clerk org id that starts with org_'); return; }
    confirm({
      title: `Set up the ${titleCase(s.plan)} demo?`,
      description: 'If this org already has a demo, its data is reset and seeded again.',
      details: [{ label: 'Business', value: f.businessName }, { label: 'Org', value: <span className="font-mono text-[12px]">{f.orgId.trim()}</span> }],
      confirmLabel: 'Set up demo',
    }, () => run(s.slot, () => apiPost<{ businessId: string; created: boolean }>(`admin/provision-demo/${s.slot}`, { orgId: f.orgId.trim(), businessName: f.businessName, trialEndsAt: endsAt }),
      (r) => `${titleCase(s.plan)} demo ${r.created ? 'created' : 'reset'}`));
  }

  function remove(a: DemoAccount) {
    confirm({
      title: `Delete ${a.name}?`, destructive: true, typeToConfirm: 'delete', confirmLabel: 'Delete for good',
      description: 'This permanently removes the business with all its transactions, journal entries and accounts. It cannot be undone.',
    }, async () => {
      try {
        await apiDelete(`admin/accounts/${a.businessId}`);
        accounts.setData((list) => (list ?? []).filter((x) => x.businessId !== a.businessId));
        toast.success('Test business deleted', { description: a.name });
      } catch (e) {
        toast.error('Could not delete', { description: errMsg(e) });
      }
    });
  }

  function seed() {
    if (!seedBiz.trim()) { toast.error('Pick or paste a business id first'); return; }
    const label = SCENARIOS.find((s) => s.value === scenario)?.label;
    confirm({ title: 'Add sample transactions?', details: [{ label: 'Business', value: nameFor(seedBiz) }, { label: 'Set', value: label }], confirmLabel: 'Add transactions' },
      () => run('seed', () => apiPost<{ inserted: number }>('admin/seed-transactions', { businessId: seedBiz.trim(), scenario }), (r) => `${r.inserted} transactions added, waiting for review`));
  }

  function clear() {
    if (!seedBiz.trim()) { toast.error('Pick or paste a business id first'); return; }
    confirm({
      title: 'Clear sample transactions?', destructive: true, confirmLabel: 'Clear',
      description: 'Removes only sample transactions that are still waiting for review. Posted entries stay.',
      details: [{ label: 'Business', value: nameFor(seedBiz) }],
    }, () => run('clear', () => apiDelete<{ deleted: number }>(`admin/clear-transactions?businessId=${encodeURIComponent(seedBiz.trim())}`), (r) => `${r.deleted} sample transactions cleared`));
  }

  function seedLibrary() {
    confirm({ title: 'Load the vendor library and MCC map?', description: 'Adds or refreshes 783 Canadian vendors and 206 card category codes used by Autopilot. Safe to run again.', confirmLabel: 'Load' },
      () => run('lib', () => apiPost<{ vendors: number; mccs: number }>('admin/seed-all'), (r) => `${r.vendors} vendors and ${r.mccs} codes loaded`));
  }

  function nameFor(id: string) {
    return accounts.data?.find((a) => a.businessId === id.trim())?.name ?? <span className="font-mono text-[12px]">{id.trim().slice(0, 13)}…</span>;
  }

  return (
    <Page>
      <PageTitle eyebrow="Platform" title="Demos"
        description="Demo and test businesses (anything without a Stripe customer). To look inside one, open the customer app and switch to its organisation."
        actions={<>
          <Button variant="outline" size="sm" asChild><a href={WEB_URL} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" />Customer app</a></Button>
          <RefreshButton onClick={accounts.reload} loading={accounts.loading} />
        </>} />

      <div className="flex flex-col gap-6">
        <Panel title="Demo and test businesses" description="Newest first, up to 50" flush>
          {accounts.loading && !accounts.data ? (
            <div className="flex flex-col gap-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-10" />)}</div>
          ) : !accounts.data?.length ? (
            <div className="px-5 py-12"><Empty icon={<FlaskConical />} title="No demo businesses yet" description="Set them up below." /></div>
          ) : (
            <ul className="divide-y divide-border">
              {accounts.data.map((a) => (
                <li key={a.businessId} className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
                  <NameCell leading={<Avatar name={a.name} />}
                    title={<Link href={`/customers/${a.businessId}`} className="hover:underline">{a.name}</Link>}
                    sub={<span className="flex flex-wrap items-center gap-2">{titleCase(a.mode)} · {date(a.createdAt)}{a.clerkOrgId ? <CopyText value={a.clerkOrgId} /> : <Pill tone="warn">No org</Pill>}</span>} />
                  <div className="flex items-center gap-2 sm:ml-auto">
                    <PlanPill plan={a.plan} />
                    <Button variant="ghost" size="sm" onClick={() => { setSeedBiz(a.businessId); document.getElementById('seed')?.scrollIntoView({ behavior: 'smooth' }); }}>Use for seeding</Button>
                    <Button variant="ghost" size="sm" aria-label={`Delete ${a.name}`} className="text-muted-foreground hover:text-danger" onClick={() => remove(a)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Set up demo businesses" description="Each slot needs an organisation that already exists in Clerk. Set up all three at once, or one at a time to reset just that demo."
          actions={<Layers className="h-4 w-4 text-muted-foreground" />}>
          <div className="grid gap-4 lg:grid-cols-3">
            {SLOTS.map((s) => (
              <div key={s.slot} className="flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-4">
                <div className="flex items-center gap-2"><PlanPill plan={s.plan} /><span className="text-[13px] text-muted-foreground">{titleCase(s.mode)} mode</span></div>
                <Field label="Clerk org id"><input value={slots[s.slot].orgId} onChange={(e) => setSlot(s.slot, 'orgId', e.target.value)} placeholder="org_…" className={`${inputCls} font-mono`} /></Field>
                <Field label="Business name"><input value={slots[s.slot].businessName} onChange={(e) => setSlot(s.slot, 'businessName', e.target.value)} className={inputCls} /></Field>
                <p className="text-[12px] text-muted-foreground">Seeds {s.seeds}.</p>
                <Button variant="outline" size="sm" className="mt-auto" disabled={!!busy} onClick={() => provisionOne(s)}>
                  {busy === s.slot ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}Set up {titleCase(s.plan)} only
                </Button>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-col gap-4 border-t border-border pt-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="sm:w-56"><Field label="Free access until"><input type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={inputCls} /></Field></div>
            <Button disabled={!!busy} onClick={provisionSuite}>{busy === 'suite' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}Set up all three</Button>
          </div>
        </Panel>

        <div className="grid gap-6 lg:grid-cols-2">
          <div id="seed" className="scroll-mt-6">
            <Panel title="Sample transactions" description="Adds transactions waiting for review, ready to show Autopilot and review." actions={<Database className="h-4 w-4 text-muted-foreground" />}>
              <div className="flex flex-col gap-4">
                <Field label="Business">
                  <select value={seedBiz} onChange={(e) => setSeedBiz(e.target.value)} className={inputCls}>
                    <option value="">Choose a demo business</option>
                    {accounts.data?.map((a) => <option key={a.businessId} value={a.businessId}>{a.name} ({a.plan ?? 'no plan'})</option>)}
                    {seedBiz && !accounts.data?.some((a) => a.businessId === seedBiz) ? <option value={seedBiz}>{seedBiz}</option> : null}
                  </select>
                </Field>
                <Field label="Set">
                  <select value={scenario} onChange={(e) => setScenario(e.target.value)} className={inputCls}>
                    {SCENARIOS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </Field>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button variant="outline" className="text-danger hover:text-danger" disabled={!!busy} onClick={clear}>
                    {busy === 'clear' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}Clear unreviewed samples
                  </Button>
                  <Button disabled={!!busy} onClick={seed}>{busy === 'seed' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Add transactions</Button>
                </div>
              </div>
            </Panel>
          </div>
          <Panel title="Autopilot reference data" description="The vendor library (783 Canadian vendors) and card category map (206 codes) that Autopilot matches against." actions={<Sparkles className="h-4 w-4 text-muted-foreground" />}>
            <div className="flex h-full flex-col justify-between gap-4">
              <p className="text-[13px] text-muted-foreground">Run this after a fresh database or when the library changes. Running it again only updates what is there.</p>
              <Button variant="outline" className="self-start" disabled={!!busy} onClick={seedLibrary}>
                {busy === 'lib' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Load vendor library and codes
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
