'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { UserProfile } from '@clerk/nextjs';
import type { SubscriptionStatusUI, SubscriptionView } from '@/lib/subscription-types';
import { BillingSection } from '@/components/settings/billing-section';
import { TeamSection, type TeamView } from '@/components/settings/team-section';
import {
  Settings, Building2, User, ShieldCheck,
  CheckCircle2, AlertCircle, Loader2, Save, RefreshCw, DollarSign,
  Sun, Moon, CreditCard, ExternalLink, Receipt,
  XCircle, Download, Sparkles, AlertTriangle,
} from 'lucide-react';
import { AdminOnly } from '@/components/admin-only';
import { toastSuccess, toastError } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useTheme } from '@/components/theme-provider';
import {
  updateBusinessSettings, verifyAccountingIntegrity, getCurrencyRates,
  updateTaxSettings,
} from '@/app/(app)/settings/actions';

interface Province { id: string; province_code: string; province_name: string; hst_rate: number | null; gst_rate: number; is_hst_province: boolean; }
interface Business { id: string; name: string; legal_name?: string; tax_id?: string; currency_code: string; fiscal_year_end: string; created_at: string; province_code?: string | null; hst_registration_number?: string | null; hst_reporting_frequency?: 'monthly' | 'quarterly' | 'annual' | null; mode?: 'business' | 'freelancer' | 'personal'; settings?: Record<string, any>; }
type Subscription = SubscriptionView;
interface SettingsClientProps { business: Business | null; subscription: Subscription | null; provinces: Province[]; team: TeamView | null; }

const selectCls = 'text-sm border border-border rounded-lg px-3 py-2 outline-none focus:border-accent-teal bg-background text-foreground';

function TaxSettingsSection({ business, provinces }: { business: Business | null; provinces: Province[] }) {
  const [provinceCode, setProvinceCode] = useState(business?.province_code ?? '');
  const [hstNumber, setHstNumber]       = useState(business?.hst_registration_number ?? '');
  const [frequency, setFrequency]       = useState<'monthly' | 'quarterly' | 'annual'>(business?.hst_reporting_frequency ?? 'quarterly');
  const [saving, startSaving] = useTransition();
  const [error, setError]     = useState<string | null>(null);

  const selectedProvince = provinces.find((p) => p.province_code === provinceCode);
  const taxLabel = selectedProvince
    ? selectedProvince.is_hst_province ? `HST ${Math.round((selectedProvince.hst_rate ?? 0) * 100)}%` : `GST ${Math.round(selectedProvince.gst_rate * 100)}%`
    : null;

  function handleSave() {
    setError(null);
    startSaving(async () => {
      const result = await updateTaxSettings({ province_code: provinceCode || undefined, hst_registration_number: hstNumber.trim() || undefined, hst_reporting_frequency: frequency });
      if (result.success) toastSuccess('Tax settings saved', 'Your Canadian tax settings have been updated.');
      else { const msg = result.error ?? 'Failed to save tax settings.'; setError(msg); toastError('Failed to save tax settings', msg); }
    });
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2 pb-4">
        <Receipt className="w-4 h-4 text-muted-foreground" /><CardTitle>Canadian Tax Settings</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!business?.hst_registration_number && (
          <div className="flex items-start gap-2 rounded-lg bg-warning-light border border-warning/20 px-4 py-3">
            <AlertCircle className="w-4 h-4 text-warning mt-0.5 shrink-0" />
            <p className="text-xs text-warning">Add your HST/GST registration number to enable full CRA remittance reporting.</p>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <Label>Province / Territory</Label>
          <select value={provinceCode} onChange={(e) => setProvinceCode(e.target.value)} className={selectCls}>
            <option value="">— Select province —</option>
            {provinces.map((p) => <option key={p.province_code} value={p.province_code}>{p.province_name} ({p.province_code})</option>)}
          </select>
          {taxLabel && (
            <p className="text-xs text-muted-foreground">Default tax rate: <span className="font-medium text-accent-teal">{taxLabel}</span>{selectedProvince?.is_hst_province ? ' (harmonised)' : ' federal only'}</p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>HST / GST Registration Number</Label>
            <Input value={hstNumber} onChange={(e) => setHstNumber(e.target.value)} placeholder="123456789RT0001" maxLength={20} />
            <p className="text-xs text-muted-foreground">Your CRA Business Number (BN). Shown on CRA reports.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>HST / GST Reporting Frequency</Label>
            <select value={frequency} onChange={(e) => setFrequency(e.target.value as 'monthly' | 'quarterly' | 'annual')} className={selectCls}>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly (most common)</option>
              <option value="annual">Annual</option>
            </select>
            <p className="text-xs text-muted-foreground">How often you file with CRA. Used as default when creating HST periods.</p>
          </div>
        </div>
        {error && <div className="flex items-center gap-1.5 text-sm text-destructive"><AlertCircle className="w-4 h-4" />{error}</div>}
        <div className="flex justify-end">
          <AdminOnly fallback={<Button disabled className="flex items-center gap-2"><Save className="w-4 h-4" />Save Tax Settings</Button>}>
            <Button onClick={handleSave} disabled={saving} className="flex items-center gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? 'Saving…' : 'Save Tax Settings'}
            </Button>
          </AdminOnly>
        </div>
      </CardContent>
    </Card>
  );
}

function SmartSortSection({ business, status }: { business: Business | null; status: SubscriptionStatusUI }) {
  const isEntitled   = status !== 'read_only' && status !== 'cancelled';
  const isFreelancer = business?.mode === 'freelancer';
  const s            = business?.settings ?? {};
  const [enabled, setEnabled]               = useState<boolean>(s.auto_sort_enabled === true);
  const [personalDefault, setPersonalDefault] = useState<boolean>(s.auto_sort_personal_default === true);
  const [saving, setSaving]                 = useState<boolean>(false);
  const [error, setError]                   = useState<string | null>(null);

  async function persist(next: { auto_sort_enabled: boolean; auto_sort_personal_default: boolean }) {
    setError(null);
    setSaving(true);
    const result = await updateBusinessSettings({ settings: next });
    setSaving(false);
    if (result.success) toastSuccess('Smart Sort updated', 'Your auto-categorization preferences have been saved.');
    else { const msg = result.error ?? 'Failed to save Smart Sort settings.'; setError(msg); toastError('Failed to save', msg); }
  }

  function handleToggleEnabled() {
    if (!isEntitled) return;
    const next = !enabled;
    setEnabled(next);
    void persist({ auto_sort_enabled: next, auto_sort_personal_default: personalDefault });
  }

  function handleTogglePersonal() {
    if (!isEntitled || !enabled) return;
    const next = !personalDefault;
    setPersonalDefault(next);
    void persist({ auto_sort_enabled: enabled, auto_sort_personal_default: next });
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2 pb-4"><Sparkles className="w-4 h-4 text-muted-foreground" /><CardTitle>Smart Sort</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">Automatically categorize new transactions using your saved rules as they are imported. Auto-sorted items stay in Needs Review with an Auto badge so you can confirm or dismiss them.</p>

        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col">
            <span className="text-sm font-medium text-foreground">Auto-categorize on import</span>
            <span className="text-xs text-muted-foreground">Applies confident rule matches automatically.</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            disabled={!isEntitled || saving}
            onClick={handleToggleEnabled}
            className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors ${enabled ? 'bg-accent-teal' : 'bg-muted'} ${(!isEntitled || saving) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${enabled ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>

        {isFreelancer && (
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col">
              <span className="text-sm font-medium text-foreground">Default unmatched to Personal</span>
              <span className="text-xs text-muted-foreground">Unmatched transactions are provisionally tagged Personal (still reviewable).</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={personalDefault}
              disabled={!isEntitled || !enabled || saving}
              onClick={handleTogglePersonal}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors ${personalDefault ? 'bg-accent-teal' : 'bg-muted'} ${(!isEntitled || !enabled || saving) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${personalDefault ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
          </div>
        )}

        {error && <div className="flex items-center gap-1.5 text-sm text-destructive"><AlertCircle className="w-4 h-4" />{error}</div>}
      </CardContent>
    </Card>
  );
}
function BusinessSettingsSection({ business }: { business: Business | null }) {
  const [name, setName]               = useState(business?.name ?? '');
  const [fiscalYearEnd, setFiscalYearEnd] = useState(business?.fiscal_year_end ? String(business.fiscal_year_end).slice(0, 10) : '');
  const [currency, setCurrency]       = useState(business?.currency_code ?? 'CAD');
  const [saving, startSaving]         = useTransition();
  const [error, setError]             = useState<string | null>(null);

  function handleSave() {
    setError(null); if (!name.trim()) { setError('Business name is required.'); return; }
    startSaving(async () => {
      const result = await updateBusinessSettings({ name: name.trim(), fiscal_year_end: fiscalYearEnd || undefined, currency_code: currency });
      if (result.success) toastSuccess('Settings saved', 'Your business settings have been updated.');
      else { const msg = result.error ?? 'Failed to save settings.'; setError(msg); toastError('Failed to save settings', msg); }
    });
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2 pb-4"><Building2 className="w-4 h-4 text-muted-foreground" /><CardTitle>Business Settings</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label>Business Name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="My Business Inc." />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>Base Currency</Label>
            <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={selectCls}>
              <option value="CAD">CAD – Canadian Dollar</option>
              <option value="USD">USD – US Dollar</option>
              <option value="EUR">EUR – Euro</option>
              <option value="GBP">GBP – British Pound</option>
              <option value="AUD">AUD – Australian Dollar</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Fiscal Year End</Label>
            <Input type="date" value={fiscalYearEnd} onChange={(e) => setFiscalYearEnd(e.target.value)} />
          </div>
        </div>
        {business && (
          <div className="text-xs text-muted-foreground">
            Business ID: <span className="font-mono">{business.id}</span><br />
            Created: {new Date(business.created_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}
          </div>
        )}
        {error && <div className="flex items-center gap-1.5 text-sm text-destructive"><AlertCircle className="w-4 h-4" />{error}</div>}
        <div className="flex justify-end">
          <AdminOnly fallback={<Button disabled className="flex items-center gap-2"><Save className="w-4 h-4" />Save Changes</Button>}>
            <Button onClick={handleSave} disabled={saving} className="flex items-center gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? 'Saving…' : 'Save Changes'}
            </Button>
          </AdminOnly>
        </div>
      </CardContent>
    </Card>
  );
}

function DisplaySection() {
  const { theme, toggleTheme } = useTheme(); const isDark = theme === 'dark';
  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2 pb-4">
        {isDark ? <Moon className="w-4 h-4 text-muted-foreground" /> : <Sun className="w-4 h-4 text-muted-foreground" />}
        <CardTitle>Display</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Theme</p>
            <p className="text-sm text-muted-foreground">{isDark ? 'Dark mode is on.' : 'Light mode is on.'} Your preference is saved automatically.</p>
          </div>
          <button onClick={toggleTheme}
            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-border hover:bg-accent hover:text-accent-foreground text-sm font-medium text-foreground transition-colors">
            {isDark ? <><Sun className="w-4 h-4" />Switch to Light</> : <><Moon className="w-4 h-4" />Switch to Dark</>}
          </button>
        </div>
      </CardContent>
    </Card>
  );
}

function CurrencyRatesSection({ baseCurrency }: { baseCurrency: string }) {
  const [rates, setRates]       = useState<Record<string, number> | null>(null);
  const [loading, startLoading] = useTransition();
  const [error, setError]       = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);

  function handleFetch() {
    setError(null);
    startLoading(async () => {
      const result = await getCurrencyRates(baseCurrency);
      if (result.success && result.data) { setRates(result.data.rates); setLastFetched(new Date()); toastSuccess('Rates refreshed', `Exchange rates for ${baseCurrency}`); }
      else { const msg = result.error ?? 'Failed to fetch rates'; setError(msg); toastError('Failed to fetch rates', msg); }
    });
  }

  const displayCurrencies = ['USD', 'CAD', 'EUR', 'GBP', 'AUD'].filter((c) => c !== baseCurrency);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between pb-4">
        <div className="flex items-center gap-2"><DollarSign className="w-4 h-4 text-muted-foreground" /><CardTitle>Exchange Rates</CardTitle></div>
        <Button variant="outline" size="sm" onClick={handleFetch} disabled={loading} className="flex items-center gap-1.5">
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          {loading ? 'Fetching…' : 'Refresh Rates'}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">Rates relative to your base currency ({baseCurrency}). Refreshed on demand — cached for 24 hours.</p>
        {error && <div className="flex items-center gap-1.5 text-sm text-destructive"><AlertCircle className="w-4 h-4" />{error}</div>}
        {rates && (
          <div className="rounded-lg border border-border overflow-hidden">
            <div className="grid grid-cols-3 gap-0 divide-y divide-border">
              {displayCurrencies.map((currency) => {
                const rate = rates[currency]; if (!rate) return null;
                return (
                  <div key={currency} className="flex items-center justify-between px-4 py-2.5 col-span-1">
                    <span className="text-sm font-medium text-foreground">{currency}</span>
                    <span className="text-sm font-mono text-foreground">{rate.toFixed(4)}</span>
                  </div>
                );
              })}
            </div>
            {lastFetched && (
              <div className="px-4 py-2 bg-muted border-t border-border">
                <p className="text-xs text-muted-foreground">Fetched {lastFetched.toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit' })} · Powered by Open Exchange Rates</p>
              </div>
            )}
          </div>
        )}
        {!rates && !loading && (
          <div className="rounded-lg bg-muted border border-border px-4 py-3 text-sm text-muted-foreground text-center">Click &quot;Refresh Rates&quot; to load current exchange rates.</div>
        )}
      </CardContent>
    </Card>
  );
}

function IntegritySection() {
  const [result, setResult] = useState<{ is_balanced: boolean; total_debits?: number; total_credits?: number; } | null>(null);
  const [running, startRunning] = useTransition();
  const [error, setError]       = useState<string | null>(null);

  function handleVerify() {
    setError(null); setResult(null);
    startRunning(async () => {
      const res = await verifyAccountingIntegrity();
      if (res.success) { setResult(res.data); toastSuccess(res.data?.is_balanced ? 'Books are balanced' : 'Balance issue detected', res.data?.is_balanced ? 'No issues found.' : 'Review your journal entries.'); }
      else { const msg = res.error ?? 'Verification failed.'; setError(msg); toastError('Integrity check failed', msg); }
    });
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2 pb-4"><ShieldCheck className="w-4 h-4 text-muted-foreground" /><CardTitle>Accounting Integrity</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">Verify all journal entries are balanced and your books are mathematically correct.</p>
        <Button variant="outline" onClick={handleVerify} disabled={running} className="w-fit flex items-center gap-2">
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
          {running ? 'Verifying…' : 'Run Integrity Check'}
        </Button>
        {error && <div className="flex items-center gap-1.5 text-sm text-destructive"><AlertCircle className="w-4 h-4" />{error}</div>}
        {result && (
          <div className={`rounded-xl border px-4 py-3 ${result.is_balanced ? 'bg-accent-teal-muted border-accent-teal/20' : 'bg-destructive/10 border-destructive/30'}`}>
            <div className="flex items-center gap-2 mb-2">
              {result.is_balanced ? <CheckCircle2 className="w-4 h-4 text-accent-teal" /> : <AlertCircle className="w-4 h-4 text-destructive" />}
              <span className={`text-sm font-medium ${result.is_balanced ? 'text-accent-teal' : 'text-destructive'}`}>
                {result.is_balanced ? 'Books are balanced — no issues found' : 'Books are NOT balanced — review journal entries'}
              </span>
            </div>
            {result.total_debits !== undefined && (
              <div className="text-xs text-muted-foreground grid grid-cols-2 gap-1 mt-2">
                <span>Total Debits: <strong>${Number(result.total_debits).toFixed(2)}</strong></span>
                <span>Total Credits: <strong>${Number(result.total_credits).toFixed(2)}</strong></span>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function SettingsClient({ business, subscription, provinces, team }: SettingsClientProps) {
  const [showProfile, setShowProfile] = useState(false);

  return (
    <div className="p-6 max-w-screen-md mx-auto">
      <div className="flex items-center gap-2 mb-6">
        <Settings className="w-5 h-5 text-muted-foreground" />
        <h1 className="text-2xl font-extrabold text-foreground">Settings</h1>
      </div>

      <div className="flex flex-col gap-5">
        <BusinessSettingsSection business={business} />
        <SmartSortSection business={business} status={subscription?.status ?? 'none'} />
        <TaxSettingsSection business={business} provinces={provinces} />
        <BillingSection subscription={subscription} />
        <TeamSection team={team} />
        <DisplaySection />
        <CurrencyRatesSection baseCurrency={business?.currency_code ?? 'CAD'} />

        <Card>
          <CardHeader className="flex-row items-center justify-between pb-4">
            <div className="flex items-center gap-2"><User className="w-4 h-4 text-muted-foreground" /><CardTitle>User Profile</CardTitle></div>
            <Button variant="outline" size="sm" onClick={() => setShowProfile((v) => !v)}>{showProfile ? 'Hide' : 'Manage Profile'}</Button>
          </CardHeader>
          {showProfile ? (
            <CardContent className="pt-0">
              <UserProfile routing="hash" appearance={{ elements: { rootBox: 'w-full', card: 'shadow-none border-0 p-0' } }} />
            </CardContent>
          ) : (
            <CardContent className="pt-0">
              <p className="text-sm text-muted-foreground">Manage your name, email address, and password via Clerk&apos;s secure profile manager.</p>
            </CardContent>
          )}
        </Card>

        <IntegritySection />
      </div>
    </div>
  );
}
