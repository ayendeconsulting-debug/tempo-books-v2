'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@tempo/ui/button';
import { Input } from '@tempo/ui/input';
import { Label } from '@tempo/ui/label';

type Result = { status: 'approved' | 'received' };

const fieldCls = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary';

export function ApplyForm() {
  const [f, setF] = useState({
    name: '', email: '', company: '', website: '', type: 'accountant', audience: '', payout_method: 'etransfer', payout_email: '', marketing_consent: false, hp: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Result | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/public/partners/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(Array.isArray(data.message) ? data.message[0] : data.message || 'Something went wrong. Please try again.');
      setDone(data as Result);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl bg-background p-6 shadow-card" role="status">
        <CheckCircle2 className="h-7 w-7 text-primary" aria-hidden="true" />
        <h2 className="text-xl font-semibold text-foreground">{done.status === 'approved' ? "You're approved" : 'Thanks, we have your application'}</h2>
        <p className="text-sm leading-relaxed text-text-secondary">
          {done.status === 'approved'
            ? 'Check your inbox: your partner link and dashboard are on their way.'
            : 'We review applications within two business days and will email you either way.'}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-xl bg-background p-6 shadow-card" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5"><Label htmlFor="pa-name">Your name</Label><Input id="pa-name" required value={f.name} onChange={set('name')} autoComplete="name" /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="pa-email">Work email</Label><Input id="pa-email" type="email" required value={f.email} onChange={set('email')} autoComplete="email" /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5"><Label htmlFor="pa-company">Company</Label><Input id="pa-company" value={f.company} onChange={set('company')} autoComplete="organization" /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="pa-site">Website</Label><Input id="pa-site" value={f.website} onChange={set('website')} placeholder="yourfirm.ca" autoComplete="url" /></div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pa-type">You are</Label>
        <select id="pa-type" value={f.type} onChange={set('type')} className={fieldCls}>
          <option value="accountant">A bookkeeper or accountant</option>
          <option value="community">A community, association or creator</option>
          <option value="user">A Tempo customer or business owner</option>
          <option value="bank">A bank or financial services firm</option>
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pa-aud">Who would you refer?</Label>
        <textarea id="pa-aud" required rows={4} value={f.audience} onChange={set('audience')} className={fieldCls}
          placeholder="For example: about 40 small business clients in the GTA, mostly trades and retail." />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pa-pay">How should we pay you?</Label>
          <select id="pa-pay" value={f.payout_method} onChange={set('payout_method')} className={fieldCls}>
            <option value="etransfer">Interac e-Transfer</option>
            <option value="stripe">Stripe</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="pa-payto">Payout email (optional)</Label><Input id="pa-payto" type="email" value={f.payout_email} onChange={set('payout_email')} placeholder="Same as above" /></div>
      </div>
      {/* Honeypot: hidden from people, bots fill it in. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="pa-hp">Leave this empty</label><input id="pa-hp" tabIndex={-1} autoComplete="off" value={f.hp} onChange={set('hp')} />
      </div>
      <label className="flex items-start gap-2 text-sm text-text-secondary">
        <input type="checkbox" checked={f.marketing_consent} onChange={set('marketing_consent')} className="mt-1 h-4 w-4" />
        <span>Send me partner tips and Tempo Books news. You can unsubscribe at any time.</span>
      </label>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      <Button type="submit" disabled={busy} className="flex items-center justify-center gap-2">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Apply to partner</Button>
      <p className="text-xs text-muted-foreground">We only use your details to run the partner program. Account emails about your link, referrals and payouts are always sent.</p>
    </form>
  );
}
