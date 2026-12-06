'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useClerk, useUser } from '@clerk/nextjs';
import {
  ArrowLeft, ArrowRight, Briefcase, Building2, Check, HardHat, LayoutGrid,
  Laptop, Loader2, Lock, PiggyBank, ShieldCheck, ShoppingBag, UtensilsCrossed, type LucideIcon,
} from 'lucide-react';
import {
  saveModeAndCountry,
  saveBusinessDetails,
  saveTaxSettings,
  getProvincesForOnboarding,
  seedAccounts,
  cancelOnboarding,
  createCheckoutSessionFromOnboarding,
} from './actions';
import { PLAN_LABEL, PLAN_PRICE_CAD, type Plan } from '@tempo/core';
import { cn } from '@/lib/utils';
import { toastError } from '@/lib/toast';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BrandMark } from '@/components/marketing/brand';

/* ── Types and data ─────────────────────────────────────────────────────── */

type Mode = 'personal' | 'freelancer' | 'business';
type Screen = 'about' | 'name' | 'industry' | 'province' | 'hst' | 'plan';
type Cycle = 'monthly' | 'annual';
type Frequency = 'monthly' | 'quarterly' | 'annual';

interface Province {
  province_code: string;
  province_name: string;
  hst_rate: number | null;
  gst_rate: number;
  is_hst_province: boolean;
}

interface Option<T extends string> {
  id: T;
  icon: LucideIcon;
  title: string;
  body: string;
}

const MODES: (Option<Mode> & { plan: string })[] = [
  { id: 'personal', icon: PiggyBank, title: 'My personal money', body: 'Budgets, savings goals and net worth.', plan: 'Basic' },
  { id: 'freelancer', icon: Briefcase, title: "I'm self-employed", body: 'One account for both personal and business spending.', plan: 'Pro' },
  { id: 'business', icon: Building2, title: 'I run an incorporated business', body: 'Dedicated business bank accounts.', plan: 'Business' },
];

const INDUSTRIES: Option<string>[] = [
  { id: 'services', icon: Briefcase, title: 'Professional services', body: 'Consulting, legal, IT, design' },
  { id: 'freelancer', icon: Laptop, title: 'Freelance work', body: 'Home office, tools, mileage' },
  { id: 'retail', icon: ShoppingBag, title: 'Retail', body: 'Stock, cost of goods sold, sales' },
  { id: 'construction', icon: HardHat, title: 'Construction', body: 'Contracts, subcontractors, materials' },
  { id: 'restaurant', icon: UtensilsCrossed, title: 'Restaurant or food', body: 'Food and drink, kitchen staff, catering' },
  { id: 'general', icon: LayoutGrid, title: 'Something else', body: 'A standard set of accounts' },
];

/** The 5 steps from SRD v40.5d; each step may have more than one screen. */
const STEPS: { label: string; screens: Screen[] }[] = [
  { label: 'About you', screens: ['about'] },
  { label: 'Business', screens: ['name', 'industry'] },
  { label: 'Tax', screens: ['province', 'hst'] },
  { label: 'Plan', screens: ['plan'] },
];

const MODE_TO_PLAN: Record<Mode, Plan> = { personal: 'basic', freelancer: 'pro', business: 'business' };

const PLAN_POINTS: Record<Plan, string[]> = {
  basic: ['Bank sync and statement import', 'Automatic categories', 'Budgets, savings goals and net worth'],
  pro: ['Everything in Basic', 'Personal and business split, mileage, T2125 estimate', 'Invoices, receipts, HST/GST and financial reports', 'Invite your accountant'],
  business: ['Full books with financial reports', 'Invoices, bills, payroll and HST/GST', 'Fiscal year lock and audit log', 'Your accountant and 3 viewers'],
};

const PLAN_TO_MODE: Record<string, Mode> = { basic: 'personal', pro: 'freelancer', business: 'business' };

function readPlanIntent(): Mode | null {
  if (typeof document === 'undefined') return null;
  const row = document.cookie.split('; ').find((r) => r.startsWith('tempo_plan_intent='));
  return row ? PLAN_TO_MODE[decodeURIComponent(row.split('=')[1])] ?? null : null;
}

/* ── Page ───────────────────────────────────────────────────────────────── */

export default function OnboardingPage() {
  const { signOut } = useClerk();
  const { user } = useUser();
  const [isPending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);

  const [screen, setScreen] = useState<Screen>('about');
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<Mode | null>(null);
  const [businessName, setBusinessName] = useState('');
  const [fiscalYearEnd, setFiscalYearEnd] = useState('');
  const [industry, setIndustry] = useState('');
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [provincesLoaded, setProvincesLoaded] = useState(false);
  const [provinceCode, setProvinceCode] = useState('');
  const [hstRegistered, setHstRegistered] = useState<boolean | null>(null);
  const [hstNumber, setHstNumber] = useState('');
  const [hstFrequency, setHstFrequency] = useState<Frequency>('quarterly');
  const [cycle, setCycle] = useState<Cycle>('monthly');

  // Preselect the plan picked on the marketing site.
  useEffect(() => {
    const intent = readPlanIntent();
    if (intent) setMode(intent);
  }, []);

  // Load provinces when the tax step opens.
  useEffect(() => {
    if (screen !== 'province' || provincesLoaded) return;
    getProvincesForOnboarding().then((r) => {
      if (r.data) setProvinces(r.data);
      else setError(r.error ?? 'Could not load provinces.');
      setProvincesLoaded(true);
    });
  }, [screen, provincesLoaded]);

  // Move focus to the new question so screen readers announce it.
  useEffect(() => {
    headingRef.current?.focus();
  }, [screen]);

  const isPersonal = mode === 'personal';

  // Screens that apply: Basic (personal) skips Business details and the HST question.
  const flow = useMemo<Screen[]>(
    () =>
      STEPS.flatMap((s) => s.screens).filter((sc) => !(isPersonal && (sc === 'name' || sc === 'industry' || sc === 'hst'))),
    [isPersonal],
  );
  const visibleSteps = STEPS.filter((s) => s.screens.some((sc) => flow.includes(sc)));
  const stepIndex = visibleSteps.findIndex((s) => s.screens.includes(screen));

  const selectedProvince = provinces.find((p) => p.province_code === provinceCode);
  const taxLabel = selectedProvince
    ? selectedProvince.is_hst_province
      ? `HST ${+((selectedProvince.hst_rate ?? 0) * 100).toFixed(2)}%`
      : `GST ${+(selectedProvince.gst_rate * 100).toFixed(2)}%`
    : null;

  function go(next: Screen) {
    setError(null);
    setScreen(next);
    window.scrollTo({ top: 0 });
  }

  function back() {
    const i = flow.indexOf(screen);
    if (i > 0) go(flow[i - 1]);
  }

  function fail(message: string) {
    setError(message);
    toastError('Could not save', message);
  }

  /* ── Continue handlers (same onboarding API as before) ────────────────── */

  function onContinue() {
    setError(null);
    switch (screen) {
      case 'about': {
        if (!mode) return setError('Choose the option that fits you best.');
        startTransition(async () => {
          const r = await saveModeAndCountry(mode, 'CA');
          if (r.error) return fail(r.error);
          if (mode === 'personal') {
            const name = user?.fullName?.trim() || user?.firstName?.trim() || 'Personal';
            const d = await saveBusinessDetails({ name, currency_code: 'CAD' });
            if (d.error) return fail(d.error);
            const s = await seedAccounts('general');
            if (s.error) toastError('Accounts not set up yet', s.error);
            go('province');
          } else {
            go('name');
          }
        });
        return;
      }
      case 'name': {
        if (!businessName.trim()) return setError('Enter your business name.');
        startTransition(async () => {
          const r = await saveBusinessDetails({
            name: businessName.trim(),
            currency_code: 'CAD',
            fiscal_year_end: fiscalYearEnd || undefined,
          });
          if (r.error) return fail(r.error);
          go('industry');
        });
        return;
      }
      case 'industry': {
        if (!industry) return setError('Choose the closest match.');
        startTransition(async () => {
          const r = await seedAccounts(industry);
          if (r.error) return fail(r.error);
          go('province');
        });
        return;
      }
      case 'province': {
        if (!provinceCode) return setError('Choose your province or territory.');
        if (!isPersonal) return go('hst');
        startTransition(async () => {
          const r = await saveTaxSettings({ province_code: provinceCode });
          if (r.error) toastError('Province not saved', `${r.error} You can set it later in Settings.`);
          go('plan');
        });
        return;
      }
      case 'hst': {
        if (hstRegistered === null) return setError('Choose yes or no.');
        startTransition(async () => {
          const r = await saveTaxSettings({
            province_code: provinceCode,
            hst_registration_number: hstRegistered ? hstNumber.trim() || undefined : undefined,
            hst_reporting_frequency: hstRegistered ? hstFrequency : undefined,
          });
          if (r.error) toastError('Tax settings not saved', `${r.error} You can update them in Settings.`);
          go('plan');
        });
        return;
      }
      case 'plan':
        return checkout();
    }
  }

  /** Last step: Stripe Checkout. The app opens after payment; bank connect comes next. */
  function checkout() {
    if (!mode) return go('about');
    startTransition(async () => {
      const r = await createCheckoutSessionFromOnboarding(MODE_TO_PLAN[mode], cycle);
      if (r.error || !r.url) return fail(r.error ?? 'Could not open checkout.');
      window.location.href = r.url;
    });
  }

  /* ── Render ───────────────────────────────────────────────────────────── */

  const continueLabel = screen === 'plan' ? 'Continue to payment' : 'Continue';
  const plan = mode ? MODE_TO_PLAN[mode] : null;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* Header with progress */}
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-[17px] font-semibold tracking-[-0.01em] text-foreground">Tempo Books</span>
          </div>
          <p className="text-[13px] text-muted-foreground" aria-live="polite">
            Step {stepIndex + 1} of {visibleSteps.length}
          </p>
        </div>
        <div className="mx-auto max-w-3xl px-4 pb-4 sm:px-6">
          <ol className="flex gap-1.5" aria-label="Progress">
            {visibleSteps.map((s, i) => (
              <li key={s.label} className="flex-1">
                <div
                  className={cn('h-1.5 rounded-full transition-colors', i <= stepIndex ? 'bg-primary' : 'bg-muted')}
                  aria-hidden="true"
                />
                <span
                  className={cn(
                    'mt-2 hidden text-xs sm:block',
                    i === stepIndex ? 'font-medium text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {s.label}
                </span>
                <span className="sr-only">
                  {s.label}: {i < stepIndex ? 'done' : i === stepIndex ? 'current step' : 'not started'}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </header>

      {/* One question per screen */}
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-36 pt-8 sm:px-6 sm:pt-12">
        {screen === 'about' && (
          <Question ref={headingRef} title="How will you use Tempo?" hint="This picks your plan and sets up the right screens. You can change plans later in Settings.">
            <OptionGroup
              label="How you will use Tempo"
              options={MODES.map((m) => ({ ...m, meta: m.plan }))}
              value={mode}
              onChange={(v) => setMode(v)}
            />
          </Question>
        )}

        {screen === 'name' && (
          <Question ref={headingRef} title="What's your business called?" hint="Use the name you file taxes under. It appears on reports and invoices.">
            <div className="flex flex-col gap-2">
              <Label htmlFor="business-name">Business name</Label>
              <Input
                id="business-name"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Northgate Consulting Inc."
                autoComplete="organization"
                autoFocus
              />
            </div>
            <details className="mt-6 rounded-lg border border-border bg-card px-4 py-3">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-foreground">
                Fiscal year end (optional)
              </summary>
              <div className="flex flex-col gap-2 pb-2 pt-1">
                <Label htmlFor="fye">Fiscal year end date</Label>
                <Input id="fye" type="date" value={fiscalYearEnd} onChange={(e) => setFiscalYearEnd(e.target.value)} />
                <p className="text-[13px] text-muted-foreground">Leave blank if your year ends on December 31.</p>
              </div>
            </details>
          </Question>
        )}

        {screen === 'industry' && (
          <Question ref={headingRef} title="What kind of work do you do?" hint="We'll create a chart of accounts that fits. You can add or rename accounts later.">
            <OptionGroup
              label="Type of work"
              options={INDUSTRIES.filter((o) => mode !== 'freelancer' || (o.id !== 'retail' && o.id !== 'restaurant'))}
              value={industry || null}
              onChange={setIndustry}
              columns
            />
          </Question>
        )}

        {screen === 'province' && (
          <Question ref={headingRef} title="Where are you based?" hint="Your province sets the HST or GST rate Tempo uses.">
            <div className="flex flex-col gap-2">
              <Label htmlFor="province">Province or territory</Label>
              <select
                id="province"
                value={provinceCode}
                onChange={(e) => setProvinceCode(e.target.value)}
                disabled={!provincesLoaded}
                className="h-12 w-full rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-60"
              >
                <option value="">{provincesLoaded ? 'Choose one' : 'Loading...'}</option>
                {provinces.map((p) => (
                  <option key={p.province_code} value={p.province_code}>
                    {p.province_name}
                  </option>
                ))}
              </select>
              {taxLabel && (
                <p className="flex items-center gap-1.5 text-sm text-success">
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Default rate {taxLabel}. Tax codes are created for you.
                </p>
              )}
            </div>
          </Question>
        )}

        {screen === 'hst' && (
          <Question ref={headingRef} title="Are you registered for HST or GST?" hint="You must register once your taxable sales pass $30,000 over four calendar quarters in a row.">
            <OptionGroup
              label="HST or GST registration"
              options={[
                { id: 'yes', icon: Check, title: 'Yes, I have an HST/GST number', body: 'Tempo tracks what you collect and can claim back.' },
                { id: 'no', icon: ArrowRight, title: 'Not yet', body: 'You can add your number later in Settings.' },
              ]}
              value={hstRegistered === null ? null : hstRegistered ? 'yes' : 'no'}
              onChange={(v) => setHstRegistered(v === 'yes')}
            />
            {hstRegistered && (
              <div className="mt-6 grid grid-cols-1 gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="hst-number">HST/GST number (optional)</Label>
                  <Input id="hst-number" value={hstNumber} onChange={(e) => setHstNumber(e.target.value)} placeholder="123456789RT0001" maxLength={20} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="hst-frequency">How often you file</Label>
                  <select
                    id="hst-frequency"
                    value={hstFrequency}
                    onChange={(e) => setHstFrequency(e.target.value as Frequency)}
                    className="h-11 w-full rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 sm:h-10 sm:text-sm"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annual">Yearly</option>
                  </select>
                </div>
              </div>
            )}
          </Question>
        )}

        {screen === 'plan' && plan && (
          <Question ref={headingRef} title={`Start your ${PLAN_LABEL[plan]} plan`} hint="Pay monthly or yearly. Cancel any time; your data is always yours.">
            <div role="radiogroup" aria-label="Billing period" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(['monthly', 'annual'] as const).map((c) => (
                <button key={c} type="button" role="radio" aria-checked={cycle === c} onClick={() => setCycle(c)}
                  className={cn('flex min-h-[72px] flex-col items-start rounded-xl border bg-card p-4 text-left transition-colors',
                    cycle === c ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-control-border')}>
                  <span className="text-base font-medium text-foreground">{c === 'monthly' ? 'Monthly' : 'Yearly'}</span>
                  <span className="text-sm text-muted-foreground">
                    ${PLAN_PRICE_CAD[plan][c]} CAD {c === 'monthly' ? 'a month' : 'a year, 2 months free'}
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-6 rounded-xl border border-border bg-card p-5">
              <p className="text-sm font-semibold text-foreground">{PLAN_LABEL[plan]} includes</p>
              <ul className="mt-3 flex flex-col gap-2 text-[15px] text-foreground">
                {PLAN_POINTS[plan].map((p) => (
                  <li key={p} className="flex gap-2.5"><Check className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden="true" />{p}</li>
                ))}
              </ul>
              <button type="button" onClick={() => go('about')} className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">
                Choose a different plan
              </button>
            </div>
            <p className="mt-4 flex items-start gap-2 text-sm text-muted-foreground">
              <Lock className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              Secure payment by Stripe. After paying you can connect your bank. Bank access through Plaid is read-only.
            </p>
            <p className="mt-2 flex items-start gap-2 text-sm text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              Prices in Canadian dollars. Sales tax may apply.
            </p>
          </Question>
        )}

        {error && (
          <p role="alert" className="mt-6 rounded-lg border border-danger/20 bg-danger-light px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        {screen === 'about' && (
          <button
            type="button"
            onClick={async () => {
              await cancelOnboarding();
              signOut({ redirectUrl: '/' });
            }}
            className="mt-8 inline-flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Cancel and return to the website
          </button>
        )}
      </main>

      {/* Back and Continue, always in the same place */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          <button
            type="button"
            onClick={back}
            disabled={isPending || flow.indexOf(screen) === 0}
            className="inline-flex min-h-12 items-center gap-2 rounded-md px-4 text-base font-medium text-foreground transition-colors hover:bg-accent disabled:invisible"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </button>
          <button
            type="button"
            onClick={onContinue}
            disabled={isPending}
            className={cn(
              'inline-flex min-h-12 min-w-[9rem] items-center justify-center gap-2 rounded-md px-6 text-base font-medium transition-colors disabled:opacity-60',
              'bg-primary text-primary-foreground hover:bg-primary-hover',
            )}
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {continueLabel}
            {!isPending && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Pieces ─────────────────────────────────────────────────────────────── */

function Question({
  ref, title, hint, children,
}: { ref: React.Ref<HTMLHeadingElement>; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <h1 ref={ref} tabIndex={-1} className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-foreground focus:outline-none sm:text-[30px]">
        {title}
      </h1>
      {hint && <p className="mt-2 text-[15px] leading-relaxed text-text-secondary">{hint}</p>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

function OptionGroup<T extends string>({
  label, options, value, onChange, columns = false,
}: {
  label: string;
  options: (Option<T> & { meta?: string })[];
  value: T | null;
  onChange: (v: T) => void;
  columns?: boolean;
}) {
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return;
    e.preventDefault();
    const i = Math.max(0, options.findIndex((o) => o.id === value));
    const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
    const next = options[(i + delta + options.length) % options.length];
    onChange(next.id);
    (e.currentTarget.querySelector(`[data-id="${next.id}"]`) as HTMLButtonElement | null)?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn('grid grid-cols-1 gap-3', columns && 'sm:grid-cols-2')}
    >
      {options.map(({ id, icon: Icon, title, body, meta }, idx) => {
        const selected = value === id;
        const focusable = selected || (value === null && idx === 0);
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            data-id={id}
            tabIndex={focusable ? 0 : -1}
            onClick={() => onChange(id)}
            className={cn(
              'flex min-h-[72px] w-full items-start gap-4 rounded-xl border bg-card p-4 text-left transition-colors',
              selected ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-control-border hover:bg-accent/40',
            )}
          >
            <span
              className={cn(
                'flex h-11 w-11 flex-none items-center justify-center rounded-lg',
                selected ? 'bg-primary text-primary-foreground' : 'bg-primary-light text-primary',
              )}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-base font-medium text-foreground">{title}</span>
                {meta && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-text-secondary">{meta} plan</span>
                )}
              </span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{body}</span>
            </span>
            <span
              className={cn(
                'mt-1 flex h-5 w-5 flex-none items-center justify-center rounded-full border',
                selected ? 'border-primary bg-primary text-primary-foreground' : 'border-control-border',
              )}
              aria-hidden="true"
            >
              {selected && <Check className="h-3.5 w-3.5" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <li className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-[15px] font-medium text-foreground">{value}</span>
    </li>
  );
}
