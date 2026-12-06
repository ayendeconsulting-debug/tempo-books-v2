import Link from 'next/link';
import { ArrowRight, Building2, CheckCircle2, Upload } from 'lucide-react';
import { ReferralAttributor } from '@/components/referral-attributor';
import { apiGet } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { KpiTile } from '@/components/ui/kpi-tile';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { HomeChart, type HomeMonth } from '@/components/charts/home-chart';
import type { AutopilotReview, ReviewGroup } from '@/lib/autopilot-types';

interface HomeSummary {
  ledger: boolean;
  period: { label: string; start: string; end: string };
  money_in: number;
  money_out: number;
  net: number;
  months: HomeMonth[];
  to_review: number;
}

async function getHome(): Promise<HomeSummary | null> {
  try { return await apiGet<HomeSummary>('/reports/home'); } catch { return null; }
}
async function getReview(): Promise<AutopilotReview | null> {
  try { return await apiGet<AutopilotReview>('/autopilot/review'); } catch { return null; }
}

const REVIEW_LIMIT = 6;

/**
 * Phase 40.5c — Home: three numbers, one chart and one To review list.
 * The same page for every plan; the numbers come from the books when
 * there are books, and from bank transactions on Basic.
 */
export default async function HomePage() {
  const [home, review] = await Promise.all([getHome(), getReview()]);

  const ledger = home?.ledger ?? true;
  const inLabel = 'Money in';
  const outLabel = 'Money out';
  const netLabel = ledger ? 'Profit' : 'Left over';
  const net = home?.net ?? 0;
  const groups: ReviewGroup[] = [...(review?.suggestions ?? []), ...(review?.unknown ?? [])];
  const waiting = review?.waiting ?? home?.to_review ?? 0;
  const hasMoney = !!home && home.months.some((m) => m.money_in !== 0 || m.money_out !== 0);

  return (
    <div className="mx-auto w-full max-w-screen-lg p-4 md:p-6">
      <ReferralAttributor />

      <div className="mb-5">
        <h1 className="text-2xl font-extrabold text-foreground">Home</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })}
        </p>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiTile className="min-w-0" label={inLabel} value={<Figure n={home?.money_in ?? 0} />} note={home?.period.label} />
        <KpiTile className="min-w-0" label={outLabel} value={<Figure n={home?.money_out ?? 0} />} note={home?.period.label} />
        <KpiTile className="min-w-0" label={netLabel} value={<Figure n={net} />} note={home?.period.label}
          noteTone={net < 0 ? 'negative' : 'neutral'} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="min-w-0 lg:col-span-3">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Last 6 months</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {hasMoney && home ? (
              <HomeChart months={home.months} inLabel={inLabel} outLabel={outLabel} />
            ) : (
              <p className="py-12 text-center text-sm text-muted-foreground">
                Your chart fills in as transactions are sorted.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="text-sm font-semibold">To review{waiting > 0 ? ` (${waiting})` : ''}</CardTitle>
            {waiting > 0 && (
              <Link href="/transactions#review" className="text-xs font-medium text-accent-teal hover:underline">
                Review all
              </Link>
            )}
          </CardHeader>
          <CardContent className="pt-0">
            {groups.length > 0 ? (
              <ul className="flex flex-col divide-y divide-border">
                {groups.slice(0, REVIEW_LIMIT).map((g) => (
                  <li key={g.merchant_key}>
                    <Link href="/transactions#review" className="flex min-h-[52px] items-center gap-3 py-2 hover:bg-muted/50">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {g.merchant}{g.count > 1 ? ` · ${g.count}` : ''}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{g.choice_label ?? 'Needs you'}</p>
                      </div>
                      <span className={`shrink-0 text-sm tabular-nums ${g.total >= 0 ? 'text-accent-teal' : 'text-foreground'}`}>
                        {g.total >= 0 ? '+' : ''}{formatCurrency(g.total)}
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : waiting > 0 ? (
              <Link href="/transactions" className="flex items-center gap-2 py-6 text-sm font-medium text-accent-teal hover:underline">
                {waiting} transaction{waiting === 1 ? '' : 's'} waiting <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : hasMoney ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <CheckCircle2 className="h-6 w-6 text-accent-teal" aria-hidden="true" />
                <p className="text-sm text-muted-foreground">All caught up. Nothing to review.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-2 py-4">
                <p className="text-sm text-muted-foreground">Bring in your transactions to get started.</p>
                <Link href="/banks" className="flex min-h-[44px] items-center gap-2 text-sm font-medium text-accent-teal hover:underline">
                  <Building2 className="h-4 w-4" aria-hidden="true" /> Connect a bank
                </Link>
                <Link href="/transactions/import" className="flex min-h-[44px] items-center gap-2 text-sm font-medium text-accent-teal hover:underline">
                  <Upload className="h-4 w-4" aria-hidden="true" /> Import a file
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** A headline amount that shrinks a little where three tiles share a narrow row. */
function Figure({ n }: { n: number }) {
  return <span className="block truncate text-xl md:text-lg lg:text-xl xl:text-2xl">{formatCurrency(n)}</span>;
}
