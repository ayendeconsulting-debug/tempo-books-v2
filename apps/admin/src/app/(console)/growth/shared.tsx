'use client';

import * as React from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@tempo/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@tempo/ui/dialog';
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

export interface Campaign {
  id: string; name: string; template_id: string; template?: EmailTemplate; segment_key: string;
  status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'cancelled';
  recipient_count: number; scheduled_at: string | null; sent_at: string | null; created_at: string;
}

export interface CampaignRecipient { id: string; email: string; business_name: string | null; status: 'pending' | 'sent' | 'failed'; sent_at: string | null; error_message: string | null }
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
}

export interface AutomationRule { id: string; name: string; trigger_event: string; template_id: string; delay_minutes: number; is_active: boolean; created_at: string }

export const LEAD_STATUSES: LeadStatus[] = ['new', 'contacted', 'nurturing', 'converted', 'lost'];
export const LEAD_TYPES: LeadType[] = ['inbound', 'cold', 'partnership'];

export const TRIGGER_LABELS: Record<string, string> = {
  'user.created': 'New sign-up',
  'payment.failed': 'Payment failed',
  'cart.abandoned': 'Checkout not finished',
  'lead.created': 'New lead from the website form',
  'lead.cold_created': 'New cold lead added by hand',
  'upcoming.payment': 'Payment coming up',
  'ai.cap_warning': 'AI allowance nearly used',
  'subscription.cancelled': 'Subscription cancelled',
};

export function CampaignStatusPill({ status }: { status: Campaign['status'] }) {
  const tone = status === 'sent' ? 'good' : status === 'sending' ? 'warn' : status === 'scheduled' ? 'info' : status === 'cancelled' ? 'bad' : 'neutral';
  return <Pill tone={tone} dot>{status.charAt(0).toUpperCase() + status.slice(1)}</Pill>;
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
