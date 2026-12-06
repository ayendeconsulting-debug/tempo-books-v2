'use client';

import * as React from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@tempo/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@tempo/ui/dialog';
import { cn } from '@tempo/ui/utils';
import { Pill, Segmented } from '@/components/kit';

/* Shapes from the Command Center API (Phase 25/36), shared by the Growth pages. */

export type Block =
  | { type: 'heading'; text: string; level?: 1 | 2 }
  | { type: 'text'; text: string }
  | { type: 'button'; label: string; url: string }
  | { type: 'image'; src: string; alt: string; href?: string }
  | { type: 'divider' };

export type TemplateCategory = 'tips' | 'broadcasts' | 'partnership' | 'cold';
export const CATEGORY_LABELS: Record<TemplateCategory, string> = {
  tips: 'Tips and onboarding', broadcasts: 'News and updates', partnership: 'Partners', cold: 'Cold outreach (CASL-limited)',
};

export interface EmailTemplate {
  id: string; name: string; key: string | null; description: string | null; subject: string; preview: string | null;
  blocks: Block[] | null; category: TemplateCategory; html_body: string | null;
  from_email: string | null; from_name: string | null; variables: string[]; is_active: boolean; version: number;
  needs_approval: boolean; approved_at: string | null; archived_at: string | null;
  created_at: string; updated_at: string;
}

export type Recurrence = 'none' | 'weekly' | 'monthly';
export interface Campaign {
  id: string; name: string; template_id: string; template?: EmailTemplate; segment_key: string;
  status: 'draft' | 'scheduled' | 'testing' | 'sending' | 'sent' | 'active' | 'paused' | 'cancelled';
  recipient_count: number; scheduled_at: string | null; sent_at: string | null; created_at: string;
  recurrence: Recurrence; next_run_at: string | null; last_run_at: string | null; run_count: number;
  subject_b: string | null; ab_test_pct: number; ab_decide_hours: number; ab_winner: 'a' | 'b' | null; ab_decide_at: string | null;
}

export interface CampaignRecipient { id: string; email: string; business_name: string | null; status: 'pending' | 'held' | 'sent' | 'failed' | 'skipped'; sent_at: string | null; error_message: string | null; variant: 'a' | 'b' | null; run_number: number }

/** Delivery results from Resend webhooks. */
export interface SendStats { sent: number; delivered: number; opened: number; clicked: number; bounced: number; complained: number; unsubscribed: number; converted: number; failed?: number; skipped?: number }
export interface CampaignResults {
  campaign: { id: string; status: Campaign['status']; subject_b: string | null; ab_winner: 'a' | 'b' | null; run_count: number; next_run_at: string | null };
  variants: (SendStats & { variant: string })[];
  recipients: { status: string; n: number }[];
}

/* ── Journeys (40.9 B) ─────────────────────────────────────────────────── */

export type Goto = 'next' | 'exit' | { step: string };
export type ConditionKind = 'has_bank' | 'is_paying' | 'past_due' | 'plan_is' | 'has_tag' | 'opened_previous' | 'clicked_previous' | 'autopilot_active' | 'setup_complete';
export type JourneyStep =
  | { id: string; type: 'send'; template_key?: string; template_id?: string; email_id?: string; props?: Record<string, unknown>; subject_b?: string }
  | { id: string; type: 'wait'; minutes: number }
  | { id: string; type: 'condition'; check: { kind: ConditionKind; value?: string }; if_true?: Goto; if_false?: Goto }
  | { id: string; type: 'tag'; add?: string[]; remove?: string[] }
  | { id: string; type: 'update_lead'; status: LeadStatus };
export type JourneyKind = 'marketing' | 'transactional' | 'cold';
export interface Journey {
  id: string; key: string | null; name: string; description: string | null; trigger_event: string;
  trigger_filter: Record<string, unknown> | null; goal_events: string[]; kind: JourneyKind; reentry_days: number | null;
  steps: JourneyStep[]; is_active: boolean; activated_at: string | null; created_at: string; updated_at: string;
}
export interface JourneyEnrollmentStats { journey_id: string; active: number; completed: number; exited: number; goals: number; total: number }
export interface StepStats extends SendStats { id: string; step_id: string | null; variant: string | null }
export interface JourneyEnrollment {
  id: string; email: string; status: 'active' | 'completed' | 'exited'; step_index: number; next_run_at: string | null;
  exit_reason: string | null; last_error: string | null; enrolled_at: string; finished_at: string | null;
}
export interface GrowthCatalog {
  events: { key: string; label: string }[];
  conditions: { kind: ConditionKind; label: string; needsValue?: boolean }[];
  emails: { id: string; name: string; category: 'transactional' | 'marketing' }[];
}
export interface GrowthSettings {
  paused: boolean; daily_cap: number; marketing_gap_days: number; window_start_hour: number; window_end_hour: number;
  default_timezone: string; large_send_threshold: number; wait_scale: number; test_mode: boolean;
  bank_reminder_days: number; lead_lost_days: number; updated_at: string;
}
export interface GrowthOverview {
  paused: boolean; test_mode: boolean; wait_scale: number; daily_cap: number; marketing_sent_today: number; active_enrollments: number;
  contacts: { total: number; mailable: number; express: number; implied: number; expired: number; cold: number; unsubscribed: number; bounced: number };
  journeys: { live: number; total: number };
}

export const KIND_LABELS: Record<JourneyKind, string> = {
  marketing: 'Marketing', transactional: 'Account notice', cold: 'Cold outreach',
};

/** Percent helper for results tables. */
export function pct(n: number, of: number) { return of ? `${Math.round((n / of) * 1000) / 10}%` : '—'; }

/** On/off switch (accessible). */
export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onChange}
      className={cn('relative h-6 w-10 flex-shrink-0 rounded-full transition-colors disabled:opacity-50', on ? 'bg-primary' : 'bg-muted-foreground/30')}>
      <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-card shadow transition-transform', on ? 'translate-x-[18px]' : 'translate-x-0.5')} />
    </button>
  );
}
export interface SegmentInfo { key: string; label: string; description: string; count: number }

export type LeadStatus = 'new' | 'contacted' | 'nurturing' | 'converted' | 'lost';
export type LeadType = 'inbound' | 'cold' | 'partnership';
export interface Lead {
  id: string; first_name: string; last_name: string; email: string; company: string | null; phone: string | null;
  source: string | null; type: LeadType; status: LeadStatus; notes: string | null; converted_at: string | null; created_at: string;
  score: number | null; score_reason: string | null; intent: string | null; urgency: string | null; recommended_action: string | null;
  enriched_company: string | null; enriched_title: string | null; enriched_size: string | null; enriched_location: string | null;
  enriched_linkedin: string | null; enriched_at: string | null;
  enrichment_status: 'pending' | 'complete' | 'failed' | 'skipped' | null; enrichment_error: string | null;
  utm_source?: string | null; utm_medium?: string | null; utm_campaign?: string | null;
  company_domain?: string | null; related_lead_id?: string | null; hubspot_id?: string | null; role_relevant?: boolean | null;
}

export interface LeadSources {
  leads: { source: string; leads: number; converted: number; last_30_days: number }[];
  revenue: { source: string; customers: number; mrr_cents: number }[];
  utm: { utm_source: string; utm_campaign: string; leads: number; converted: number }[];
}

export const LEAD_STATUSES: LeadStatus[] = ['new', 'contacted', 'nurturing', 'converted', 'lost'];
export const LEAD_TYPES: LeadType[] = ['inbound', 'cold', 'partnership'];

const CAMPAIGN_STATUS_LABEL: Partial<Record<Campaign['status'], string>> = { testing: 'Testing subjects', active: 'Recurring' };
export function CampaignStatusPill({ status }: { status: Campaign['status'] }) {
  const tone = status === 'sent' || status === 'active' ? 'good' : status === 'sending' || status === 'testing' ? 'warn' : status === 'scheduled' ? 'info' : status === 'cancelled' ? 'bad' : 'neutral';
  return <Pill tone={tone} dot>{CAMPAIGN_STATUS_LABEL[status] ?? status.charAt(0).toUpperCase() + status.slice(1)}</Pill>;
}

export function LeadStatusPill({ status }: { status: LeadStatus }) {
  const tone = status === 'converted' ? 'good' : status === 'contacted' ? 'warn' : status === 'new' ? 'info' : 'neutral';
  return <Pill tone={tone}>{status.charAt(0).toUpperCase() + status.slice(1)}</Pill>;
}

export function ScorePill({ score }: { score: number | null | undefined }) {
  if (score == null) return <span className="text-muted-foreground">—</span>;
  const tone = score >= 8 ? 'bad' : score >= 5 ? 'warn' : 'neutral';
  return <Pill tone={tone}>{score}/10</Pill>;
}

/** Fills template variables from a lead (same mapping as the Phase 25 wizard). */
export function leadVars(lead: Lead, vars: string[]): Record<string, string> {
  const today = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  const map: Record<string, string> = {
    contact_name: `${lead.first_name} ${lead.last_name}`.trim(),
    organization_name: lead.company ?? '', bank_name: lead.company ?? '', program_name: lead.company ?? '',
    org_program_type: lead.notes ?? '', original_send_date: today, first_name: lead.first_name, last_name: lead.last_name,
  };
  return Object.fromEntries(vars.filter((v) => v in map).map((v) => [v, map[v]]));
}

export type FrameWidth = 'desktop' | 'phone';

/** Force the email's own dark-mode rules on, the way Apple Mail would. */
function forceDark(html: string): string {
  return html.replace(/@media \(prefers-color-scheme: dark\)/g, '@media all');
}

/** Sandboxed email render. Scripts never run (no allow-scripts). */
export function EmailFrame({ html, width = 'desktop', dark = false, className }: { html: string; width?: FrameWidth; dark?: boolean; className?: string }) {
  return (
    <div className={`mx-auto transition-[max-width] ${width === 'phone' ? 'max-w-[390px]' : 'max-w-[720px]'} ${className ?? ''}`}>
      <iframe srcDoc={dark ? forceDark(html) : html} sandbox="" title="Email preview"
        className="h-[65dvh] w-full rounded-lg border border-border bg-page" />
    </div>
  );
}

/** Desktop / phone, light / dark and HTML / plain text switches for any preview. */
export function PreviewControls({
  width, setWidth, dark, setDark, mode, setMode, hasText = true,
}: {
  width: FrameWidth; setWidth: (w: FrameWidth) => void; dark: boolean; setDark: (d: boolean) => void;
  mode: 'html' | 'text'; setMode: (m: 'html' | 'text') => void; hasText?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented label="Width" value={width} onChange={setWidth} options={[{ value: 'desktop', label: 'Desktop' }, { value: 'phone', label: 'Phone' }]} />
      <Segmented label="Theme" value={dark ? 'dark' : 'light'} onChange={(v) => setDark(v === 'dark')} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      {hasText ? <Segmented label="Format" value={mode} onChange={setMode} options={[{ value: 'html', label: 'HTML' }, { value: 'text', label: 'Plain text' }]} /> : null}
    </div>
  );
}

export function PlainText({ text }: { text: string }) {
  return <pre className="mx-auto h-[65dvh] max-w-[720px] overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-card p-5 font-mono text-[12px] leading-relaxed text-foreground">{text || '(no plain-text version)'}</pre>;
}

export function EmailPreview({
  open, onOpenChange, subject, html, text, onEdit,
}: { open: boolean; onOpenChange: (o: boolean) => void; subject: string; html: string; text?: string; onEdit?: () => void }) {
  const [width, setWidth] = React.useState<FrameWidth>('desktop');
  const [dark, setDark] = React.useState(false);
  const [mode, setMode] = React.useState<'html' | 'text'>('html');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] max-w-3xl flex-col gap-0 p-0">
        <DialogHeader className="flex-row items-start justify-between gap-4 border-b border-border px-6 py-4 text-left">
          <div className="min-w-0">
            <DialogDescription className="text-[11px] font-semibold uppercase tracking-[0.08em]">Email preview</DialogDescription>
            <DialogTitle className="mt-1 truncate text-[15px]">{subject || '(no subject)'}</DialogTitle>
          </div>
          {onEdit ? <Button variant="outline" size="sm" className="mr-8" onClick={onEdit}><Pencil className="h-3.5 w-3.5" />Edit template</Button> : null}
        </DialogHeader>
        <div className="border-b border-border px-6 py-3"><PreviewControls width={width} setWidth={setWidth} dark={dark} setDark={setDark} mode={mode} setMode={setMode} hasText={text !== undefined} /></div>
        <div className="flex-1 overflow-auto bg-muted/40 p-4">
          {mode === 'text' ? <PlainText text={text ?? ''} /> : <EmailFrame html={html} width={width} dark={dark} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function errMsg(e: unknown) { return e instanceof Error ? e.message : 'Something went wrong'; }

export function usePreview() {
  const [state, setState] = React.useState<{ open: boolean; subject: string; html: string; text?: string; template?: EmailTemplate }>({ open: false, subject: '', html: '' });
  return {
    state,
    show: (subject: string, html: string, template?: EmailTemplate, text?: string) => setState({ open: true, subject, html, text, template }),
    setOpen: (open: boolean) => setState((s) => ({ ...s, open })),
  };
}
