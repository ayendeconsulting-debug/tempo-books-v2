'use client';

import { useState, useTransition } from 'react';
import { Download, FileText, Sparkles, Loader2, AlertCircle, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Button } from '@tempo/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@tempo/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@tempo/ui/table';
import { IncomeStatementChart } from '@/components/charts/income-statement-chart';
import { BalanceSheetChart }    from '@/components/charts/balance-sheet-chart';
import { getReportNarrative, downloadReport } from '@/app/(app)/reports/[type]/actions';
import { SampleBanner } from '@/components/onboarding/sample-data';

interface ReportViewerProps {
  type:      string;
  label:     string;
  data:      any;
  startDate: string;
  endDate:   string;
  /** Phase 40.10: sample data mode (example business). No exports, no AI narrative. */
  sampleName?: string;
}

function triggerDownload(base64: string, filename: string, format: 'pdf' | 'csv') {
  const mimeType = format === 'pdf' ? 'application/pdf' : 'text/csv';
  const byteChars = atob(base64);
  const byteArray = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) byteArray[i] = byteChars.charCodeAt(i);
  const blob = new Blob([byteArray], { type: mimeType });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function ExportButtons({ type, params }: { type: string; params: Record<string, string> }) {
  const [loadingPdf, startPdf] = useTransition();
  const [loadingCsv, startCsv] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function handleExport(format: 'pdf' | 'csv', start: (fn: () => void) => void) {
    setError(null);
    start(async () => {
      const result = await downloadReport(type, format, params);
      if (result.success && result.data && result.filename) {
        triggerDownload(result.data, result.filename, format);
      } else {
        setError(result.error ?? 'Export failed.');
      }
    });
  }

  return (
    <div className="flex items-center gap-2 flex-shrink-0">
      {error && <span className="text-xs text-destructive">{error}</span>}
      <Button variant="outline" size="sm" onClick={() => handleExport('csv', startCsv)} disabled={loadingCsv || loadingPdf} className="flex items-center gap-1.5">
        {loadingCsv ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}CSV
      </Button>
      <Button variant="outline" size="sm" onClick={() => handleExport('pdf', startPdf)} disabled={loadingPdf || loadingCsv} className="flex items-center gap-1.5">
        {loadingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}PDF
      </Button>
    </div>
  );
}

function NarrativePanel({ type, params }: { type: 'income-statement' | 'balance-sheet'; params: Record<string, string> }) {
  const [open, setOpen]           = useState(false);
  const [narrative, setNarrative] = useState<string | null>(null);
  const [loading, startLoading]   = useTransition();
  const [error, setError]         = useState<string | null>(null);

  async function handleLoad() {
    if (narrative) { setOpen((v) => !v); return; }
    setOpen(true); setError(null);
    startLoading(async () => {
      const result = await getReportNarrative(type, params);
      if (result.success) { setNarrative(result.narrative ?? null); }
      else { setError(result.error ?? 'Failed to generate narrative.'); }
    });
  }

  return (
    <div className="mt-4">
      <button onClick={handleLoad} className="flex items-center gap-2 text-sm text-accent-teal hover:text-accent-teal/80 font-medium transition-colors">
        <Sparkles className="w-4 h-4" />
        {open ? 'Hide' : 'Show'} AI narrative
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div className="mt-3 rounded-xl border px-4 py-4" style={{ backgroundColor: "var(--de-accent-teal-muted)", borderColor: "color-mix(in srgb, var(--de-accent-teal) 20%, transparent)" }}>
          <div className="flex items-center gap-2 mb-2">
            <Sparkles className="w-4 h-4 text-accent-teal" />
            <span className="text-sm font-medium text-accent-teal">AI Summary</span>
          </div>
          {loading   && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" />Generating narrative...</div>}
          {error     && <div className="flex items-center gap-1.5 text-sm text-destructive"><AlertCircle className="w-4 h-4" />{error}</div>}
          {narrative && !loading && <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{narrative}</p>}
          <p className="text-xs text-muted-foreground mt-3">AI narratives are for guidance only - always verify with your accountant.</p>
        </div>
      )}
    </div>
  );
}

function IncomeStatementTable({ data }: { data: any }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 px-4">Revenue</h3>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Account</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
            <TableBody>
              {(data.revenue ?? []).map((line: any) => (
                <TableRow key={line.account_id}>
                  <TableCell><span className="text-xs text-muted-foreground mr-2">{line.account_code}</span>{line.account_name}</TableCell>
                  <TableCell className="text-right text-accent-teal font-medium">{formatCurrency(line.net_amount ?? line.balance ?? line.amount ?? 0)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-muted font-semibold">
                <TableCell>Total Revenue</TableCell>
                <TableCell className="text-right text-accent-teal">{formatCurrency(data.total_revenue ?? 0)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
      <div>
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 px-4">Expenses</h3>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Account</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
            <TableBody>
              {(data.expenses ?? []).map((line: any) => (
                <TableRow key={line.account_id}>
                  <TableCell><span className="text-xs text-muted-foreground mr-2">{line.account_code}</span>{line.account_name}</TableCell>
                  <TableCell className="text-right text-accent-coral font-medium">{formatCurrency(line.net_amount ?? line.balance ?? line.amount ?? 0)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-muted font-semibold">
                <TableCell>Total Expenses</TableCell>
                <TableCell className="text-right text-accent-coral">{formatCurrency(data.total_expenses ?? 0)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
      <div className="border-t-2 border-border pt-4 px-4">
        <div className="flex items-center justify-between">
          <span className="text-base font-bold text-foreground">Net Income</span>
          <span className={`text-lg font-bold ${(data.net_income ?? 0) >= 0 ? 'text-accent-teal' : 'text-accent-coral'}`}>
            {formatCurrency(data.net_income ?? 0)}
          </span>
        </div>
      </div>
    </div>
  );
}

function BalanceSheetTable({ data }: { data: any }) {
  const sections = [
    { key: 'assets',      label: 'Assets',      total: data.total_assets,      colorClass: 'text-accent-teal' },
    { key: 'liabilities', label: 'Liabilities', total: data.total_liabilities, colorClass: 'text-accent-coral' },
    { key: 'equity',      label: 'Equity',      total: data.total_equity,      colorClass: 'text-accent-purple' },
  ];
  return (
    <div className="flex flex-col gap-6">
      {sections.map(({ key, label, total, colorClass }) => (
        <div key={key}>
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 px-4">{label}</h3>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Account</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
              <TableBody>
                {(data[key] ?? []).map((line: any) => (
                  <TableRow key={line.account_id}>
                    <TableCell><span className="text-xs text-muted-foreground mr-2">{line.account_code}</span>{line.account_name}</TableCell>
                    <TableCell className={`text-right font-medium ${colorClass}`}>{formatCurrency(line.net_amount ?? line.balance ?? line.amount ?? 0)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted font-semibold">
                  <TableCell>Total {label}</TableCell>
                  <TableCell className={`text-right ${colorClass}`}>{formatCurrency(total ?? 0)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>
      ))}
      <div className="px-4 flex items-center gap-2">
        {data.is_balanced
          ? <div className="flex items-center gap-1.5 text-sm text-accent-teal"><CheckCircle2 className="w-4 h-4" />Balance sheet is balanced - Assets = Liabilities + Equity</div>
          : <div className="flex items-center gap-1.5 text-sm text-destructive"><AlertCircle className="w-4 h-4" />Balance sheet is NOT balanced - review journal entries</div>}
      </div>
    </div>
  );
}

function TrialBalanceTable({ data }: { data: any }) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Code</TableHead><TableHead>Account</TableHead><TableHead>Type</TableHead>
            <TableHead className="text-right">Debits</TableHead><TableHead className="text-right">Credits</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(data.lines ?? []).map((line: any) => (
            <TableRow key={line.account_id}>
              <TableCell className="text-xs text-muted-foreground">{line.account_code}</TableCell>
              <TableCell>{line.account_name}</TableCell>
              <TableCell className="capitalize text-muted-foreground text-sm">{line.account_type}</TableCell>
              <TableCell className="text-right font-medium">{line.total_debits  > 0 ? formatCurrency(line.total_debits)  : '-'}</TableCell>
              <TableCell className="text-right font-medium">{line.total_credits > 0 ? formatCurrency(line.total_credits) : '-'}</TableCell>
            </TableRow>
          ))}
          <TableRow className="bg-muted font-semibold border-t-2 border-border">
            <TableCell colSpan={3}>Totals</TableCell>
            <TableCell className="text-right">{formatCurrency(data.grand_total_debits  ?? data.total_debits  ?? 0)}</TableCell>
            <TableCell className="text-right">{formatCurrency(data.grand_total_credits ?? data.total_credits ?? 0)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <div className="px-4 pt-3 flex items-center gap-2">
        {data.is_balanced
          ? <div className="flex items-center gap-1.5 text-sm text-accent-teal"><CheckCircle2 className="w-4 h-4" />Trial balance is balanced</div>
          : <div className="flex items-center gap-1.5 text-sm text-destructive"><AlertCircle className="w-4 h-4" />Trial balance is NOT balanced</div>}
      </div>
    </div>
  );
}

function GeneralLedgerTable({ data }: { data: any }) {
  const accounts = data.accounts ?? (data.account_id ? [data] : data.ledger ?? []);
  return (
    <div className="flex flex-col gap-6">
      {accounts.map((account: any) => (
        <div key={account.account_id ?? account.id}>
          <h3 className="text-sm font-semibold text-foreground mb-1 px-4">
            <span className="text-muted-foreground mr-2">{account.account_code}</span>{account.account_name}
          </h3>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead><TableHead>Description</TableHead>
                  <TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(account.lines ?? account.entries ?? []).map((line: any, i: number) => (
                  <TableRow key={i}>
                    <TableCell className="text-muted-foreground whitespace-nowrap text-sm">{line.entry_date ? formatDate(line.entry_date) : '-'}</TableCell>
                    <TableCell className="max-w-[180px] truncate text-sm">{line.description ?? '-'}</TableCell>
                    <TableCell className="text-right text-sm">{line.debit_amount  > 0 ? formatCurrency(line.debit_amount)  : '-'}</TableCell>
                    <TableCell className="text-right text-sm">{line.credit_amount > 0 ? formatCurrency(line.credit_amount) : '-'}</TableCell>
                    <TableCell className="text-right font-medium text-sm">{formatCurrency(line.running_balance ?? line.balance ?? 0)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      ))}
      {accounts.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">No ledger entries found for this period.</p>}
    </div>
  );
}

const inputCls = 'text-sm border border-border rounded-lg px-3 py-2 outline-none focus:border-accent-teal bg-background text-foreground transition-colors';

export function ReportViewer({ type, label, data, startDate: initialStart, endDate: initialEnd, sampleName }: ReportViewerProps) {
  const sample = !!sampleName;
  const [startDate, setStartDate] = useState(initialStart);
  const [endDate, setEndDate]     = useState(initialEnd);

  const exportParams: Record<string, string>    = { startDate, endDate };
  const narrativeParams: Record<string, string> = type === 'balance-sheet' ? { asOfDate: endDate } : { startDate, endDate };
  const supportsNarrative = type === 'income-statement' || type === 'balance-sheet';

  function handleFilterChange() {
    const url = new URL(window.location.href);
    url.searchParams.set('startDate', startDate);
    url.searchParams.set('endDate', endDate);
    window.location.href = url.toString();
  }

  return (
    <div className="p-4 md:p-6 max-w-screen-lg">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-extrabold text-foreground">{label}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {type === 'balance-sheet' ? `As of ${formatDate(endDate)}` : `${formatDate(startDate)} - ${formatDate(endDate)}`}
          </p>
        </div>
        {!sample && <div data-tip="report-export"><ExportButtons type={type} params={exportParams} /></div>}
      </div>

      {sample && <SampleBanner name={sampleName} />}

      {!sample && <Card className="mb-5" data-tip="report-dates">
        <CardContent className="pt-4 pb-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">{type === 'balance-sheet' ? 'From' : 'Start Date'}</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">{type === 'balance-sheet' ? 'As Of Date' : 'End Date'}</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputCls} />
            </div>
            <Button onClick={handleFilterChange} size="sm">Apply</Button>
          </div>
        </CardContent>
      </Card>}

      {data && type === 'income-statement' && (
        <Card className="mb-5">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Overview</CardTitle></CardHeader>
          <CardContent className="pt-0">
            <IncomeStatementChart totalRevenue={data.total_revenue ?? 0} totalExpenses={data.total_expenses ?? 0} netIncome={data.net_income ?? 0} />
          </CardContent>
        </Card>
      )}

      {data && type === 'balance-sheet' && (
        <Card className="mb-5">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Overview</CardTitle></CardHeader>
          <CardContent className="pt-0">
            <BalanceSheetChart totalAssets={data.total_assets ?? 0} totalLiabilities={data.total_liabilities ?? 0} totalEquity={data.total_equity ?? 0} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="pt-5 pb-5">
          {!data ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <AlertCircle className="w-8 h-8 text-muted-foreground mb-3" />
              <p className="text-sm font-medium text-foreground">Nothing to show for these dates yet</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                This report is built from your sorted transactions. Once your bank is connected and transactions are sorted, it fills in on its own.
              </p>
              <a href="/banks?setup=connect_bank" className="mt-3 min-h-10 px-3 py-2 text-sm font-medium text-accent-teal hover:underline">Connect your bank</a>
            </div>
          ) : (
            <>
              {type === 'income-statement' && <IncomeStatementTable data={data} />}
              {type === 'balance-sheet'    && <BalanceSheetTable    data={data} />}
              {type === 'trial-balance'    && <TrialBalanceTable    data={data} />}
              {type === 'general-ledger'   && <GeneralLedgerTable   data={data} />}
            </>
          )}
        </CardContent>
      </Card>

      {supportsNarrative && data && !sample && (
        <NarrativePanel type={type as 'income-statement' | 'balance-sheet'} params={narrativeParams} />
      )}
    </div>
  );
}
