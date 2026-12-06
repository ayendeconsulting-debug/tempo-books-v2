'use client';

import { useState } from 'react';
import { Check, Copy, Gift, Mail } from 'lucide-react';
import { Button } from '@tempo/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@tempo/ui/card';
import { toastError, toastSuccess } from '@/lib/toast';

export interface MyReferral {
  code: string;
  url: string;
  friend_discount_pct: number;
  credit_months: number;
  hold_days: number;
  totals: { joined: number; paying: number; credited: number; credit_cents: number };
  referrals: { id: string; friend: string; status: 'signed_up' | 'held' | 'credited' | 'void'; joined_at: string; credit_due_at: string | null; credited_at: string | null; credit_cents: number | null }[];
}

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const cad = (cents: number) => `$${(cents / 100).toFixed(2)}`;

function statusText(r: MyReferral['referrals'][number]): { label: string; tone: string } {
  switch (r.status) {
    case 'credited': return { label: `Credit added ${fmt(r.credited_at)}`, tone: 'text-foreground' };
    case 'held': return { label: `Paying. Your credit arrives ${fmt(r.credit_due_at)}`, tone: 'text-foreground' };
    case 'signed_up': return { label: 'Joined, not paying yet', tone: 'text-muted-foreground' };
    default: return { label: 'Not eligible', tone: 'text-muted-foreground' };
  }
}

/** Phase 40.9 D — Settings, Refer a friend: share link, how it works, and progress. */
export function ReferralSection({ referral }: { referral: MyReferral | null }) {
  const [copied, setCopied] = useState(false);
  if (!referral) return null;
  const months = referral.credit_months === 1 ? 'one month' : `${referral.credit_months} months`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(referral!.url);
      setCopied(true);
      toastSuccess('Link copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toastError('Could not copy', 'Select the link and copy it instead.');
    }
  }

  const mailto = `mailto:?subject=${encodeURIComponent('Calmer bookkeeping with Tempo Books')}&body=${encodeURIComponent(
    `I use Tempo Books for my bookkeeping. If you sign up with my link you get ${referral.friend_discount_pct}% off your first month:\n\n${referral.url}`,
  )}`;

  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2 pb-4"><Gift className="w-4 h-4 text-muted-foreground" /><CardTitle>Refer a friend</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Your friend gets <strong className="text-foreground">{referral.friend_discount_pct}% off their first month</strong>. Once their first payment
          has cleared {referral.hold_days} days, you get <strong className="text-foreground">{months} free</strong>, taken off your next bill.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input readOnly value={referral.url} aria-label="Your referral link" onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground" />
          <div className="flex gap-2">
            <Button type="button" onClick={copy} className="flex items-center gap-2">{copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}Copy link</Button>
            <Button variant="outline" asChild><a href={mailto} className="flex items-center gap-2"><Mail className="w-4 h-4" />Email</a></Button>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-lg border border-border p-3"><p className="text-lg font-bold text-foreground">{referral.totals.joined}</p><p className="text-xs text-muted-foreground">Joined</p></div>
          <div className="rounded-lg border border-border p-3"><p className="text-lg font-bold text-foreground">{referral.totals.paying}</p><p className="text-xs text-muted-foreground">Paying</p></div>
          <div className="rounded-lg border border-border p-3"><p className="text-lg font-bold text-foreground">{cad(referral.totals.credit_cents)}</p><p className="text-xs text-muted-foreground">Credit earned</p></div>
        </div>
        {referral.referrals.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {referral.referrals.slice(0, 10).map((r) => {
              const s = statusText(r);
              return (
                <li key={r.id} className="flex flex-col gap-0.5 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-foreground">{r.friend} <span className="text-muted-foreground">· joined {fmt(r.joined_at)}</span></span>
                  <span className={s.tone}>{s.label}{r.credit_cents ? ` (${cad(r.credit_cents)})` : ''}</span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">Credit is for new customers only. Referring yourself or your own team does not count.</p>
      </CardContent>
    </Card>
  );
}
