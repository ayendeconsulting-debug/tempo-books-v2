'use client';

import * as React from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@tempo/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@tempo/ui/dialog';
import { Pill } from '@/components/kit';

/* Shapes from the Command Center API (Phase 25/36), shared by the Growth pages. */

export interface EmailTemplate {
  id: string; name: string; description: string | null; subject: string; html_body: string;
  from_email: string | null; from_name: string | null; variables: string[]; is_active: boolean; version: number;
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

/** Sandboxed email preview. Scripts never run (no allow-scripts). */
export function EmailPreview({
  open, onOpenChange, subject, html, onEdit,
}: { open: boolean; onOpenChange: (o: boolean) => void; subject: string; html: string; onEdit?: () => void }) {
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
        <div className="flex-1 overflow-auto bg-muted/40 p-4">
          <iframe srcDoc={html} sandbox="" title="Email preview" className="h-[65dvh] w-full rounded-lg border border-border bg-white" />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function errMsg(e: unknown) { return e instanceof Error ? e.message : 'Something went wrong'; }

export function usePreview() {
  const [state, setState] = React.useState<{ open: boolean; subject: string; html: string; template?: EmailTemplate }>({ open: false, subject: '', html: '' });
  return {
    state,
    show: (subject: string, html: string, template?: EmailTemplate) => setState({ open: true, subject, html, template }),
    setOpen: (open: boolean) => setState((s) => ({ ...s, open })),
  };
}
