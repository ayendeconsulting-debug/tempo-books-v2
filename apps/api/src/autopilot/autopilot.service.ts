import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, MoreThanOrEqual, Repository } from 'typeorm';
import { hasFeature, isPlan, Plan } from '@tempo/core';
import { RawTransaction, RawTransactionSource, RawTransactionStatus } from '../entities/raw-transaction.entity';
import { Account, AccountSubtype } from '../entities/account.entity';
import { Business, BusinessMode } from '../entities/business.entity';
import { Subscription } from '../entities/subscription.entity';
import { MerchantMemory } from '../entities/merchant-memory.entity';
import { AutopilotRule } from '../entities/autopilot-rule.entity';
import { AutopilotEvent, AutopilotEventAction } from '../entities/autopilot-event.entity';
import { VendorLibrary } from '../entities/vendor-library.entity';
import { BudgetCategory } from '../entities/budget-category.entity';
import { ClassifiedTransaction, ClassificationMethod } from '../entities/classified-transaction.entity';
import { JournalEntry, JournalEntryStatus } from '../entities/journal-entry.entity';
import { JournalLine } from '../entities/journal-line.entity';
import { TaxTransaction } from '../entities/tax-transaction.entity';
import { TransactionSplit } from '../entities/transaction-split.entity';
import { Invoice, InvoiceStatus } from '../entities/invoice.entity';
import { ClassificationService } from '../reports/services/classification.service';
import { TransferService } from '../reports/services/transfer.service';
import { SplitTransactionService } from '../reports/services/split-transaction.service';
import { InvoiceService } from '../invoice/invoice.service';
import { SmartMatchAuditService } from '../smart-match/smart-match-audit.service';
import { aiCallCap } from '../billing/ai-cap';
import { normalizeMerchant } from './merchant';
import {
  AUTO_RULE_STREAK,
  AutopilotMode,
  Choice,
  LEARNING_CONFIRMATIONS,
  Signal,
  combineSignals,
  decideAction,
  shouldPause,
} from './scoring';
import {
  EngineCtx,
  EngineTx,
  MemoryLite,
  applyLearning,
  applyUndo,
  confidenceLabel,
  gatherSignals,
  sameChoice,
} from './engine';
import { findTransferPairs, TransferPair, TRANSFER_WINDOW_DAYS } from './transfer-match';
import { BankLinkService } from './bank-link.service';
import { AI_BATCH_SIZE, AiMerchantInput, AutopilotAiService } from './autopilot-ai.service';
import { describeRule, RuleConditions, RuleActions } from './rules-engine';

export interface AutopilotSettings {
  mode: AutopilotMode;
  paused_reason: string | null;
  paused_at: string | null;
}

export interface RunResult {
  processed: number;
  auto_posted: number;
  suggested: number;
  review: number;
  ai_calls: number;
}

export interface ConfirmResult {
  ok: true;
  journal_entry_id: string | null;
  /** Ask "Always do this for X?" */
  ask_always: { merchant_key: string; merchant: string; choice: Choice } | null;
  /** How many other waiting lines have the same merchant. */
  similar_count: number;
  rule_created: { id: string; name: string } | null;
}

const ACTIVE_INVOICE_STATUSES = [InvoiceStatus.SENT, InvoiceStatus.VIEWED, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE];
const RUN_LIMIT = 2000;
const AUTOPILOT_USER = 'autopilot';

@Injectable()
export class AutopilotService {
  private readonly logger = new Logger(AutopilotService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(RawTransaction) private readonly rawRepo: Repository<RawTransaction>,
    @InjectRepository(Account) private readonly accountRepo: Repository<Account>,
    @InjectRepository(Business) private readonly businessRepo: Repository<Business>,
    @InjectRepository(Subscription) private readonly subRepo: Repository<Subscription>,
    @InjectRepository(MerchantMemory) private readonly memoryRepo: Repository<MerchantMemory>,
    @InjectRepository(AutopilotRule) private readonly ruleRepo: Repository<AutopilotRule>,
    @InjectRepository(AutopilotEvent) private readonly eventRepo: Repository<AutopilotEvent>,
    @InjectRepository(VendorLibrary) private readonly vendorRepo: Repository<VendorLibrary>,
    @InjectRepository(BudgetCategory) private readonly categoryRepo: Repository<BudgetCategory>,
    @InjectRepository(ClassifiedTransaction) private readonly classifiedRepo: Repository<ClassifiedTransaction>,
    @InjectRepository(Invoice) private readonly invoiceRepo: Repository<Invoice>,
    private readonly classificationService: ClassificationService,
    private readonly transferService: TransferService,
    private readonly splitService: SplitTransactionService,
    private readonly invoiceService: InvoiceService,
    private readonly auditService: SmartMatchAuditService,
    private readonly bankLinks: BankLinkService,
    private readonly ai: AutopilotAiService,
  ) {}

  // ── Settings ──────────────────────────────────────────────────────────────

  async getSettings(businessId: string): Promise<AutopilotSettings> {
    const b = await this.businessRepo.findOne({ where: { id: businessId }, select: ['id', 'settings'] });
    const s = (b?.settings ?? {}).autopilot ?? {};
    const mode: AutopilotMode = ['off', 'suggest', 'auto'].includes(s.mode) ? s.mode : 'auto';
    return { mode, paused_reason: s.paused_reason ?? null, paused_at: s.paused_at ?? null };
  }

  async updateSettings(businessId: string, mode: AutopilotMode, userId: string): Promise<AutopilotSettings> {
    if (!['off', 'suggest', 'auto'].includes(mode)) throw new BadRequestException('Choose Off, Suggest only or Auto-post');
    await this.writeSettings(businessId, { mode, paused_reason: null, paused_at: null });
    await this.logEvent(businessId, null, null, 'paused', { detail: { mode, by: 'user' }, userId });
    return this.getSettings(businessId);
  }

  private async writeSettings(businessId: string, next: AutopilotSettings): Promise<void> {
    await this.dataSource.query(
      `UPDATE businesses SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{autopilot}', $2::jsonb, true) WHERE id = $1`,
      [businessId, JSON.stringify(next)],
    );
  }

  // ── Context ───────────────────────────────────────────────────────────────

  private async planOf(businessId: string): Promise<{ plan: Plan | null; sub: Subscription | null }> {
    const sub = await this.subRepo.findOne({ where: { business_id: businessId } });
    const plan = sub && sub.status !== 'incomplete' && isPlan(sub.plan) ? (sub.plan as Plan) : null;
    return { plan, sub };
  }

  private async hasLedger(businessId: string): Promise<boolean> {
    const [{ plan }, business] = await Promise.all([
      this.planOf(businessId),
      this.businessRepo.findOne({ where: { id: businessId }, select: ['id', 'mode'] }),
    ]);
    if (plan) return hasFeature(plan, 'ledger');
    return business?.mode !== BusinessMode.PERSONAL;
  }

  private async loadMemory(businessId: string): Promise<Map<string, MemoryLite>> {
    const rows = await this.memoryRepo.find({ where: { business_id: businessId } });
    if (rows.length === 0) await this.bootstrapMemory(businessId);
    const all = rows.length ? rows : await this.memoryRepo.find({ where: { business_id: businessId } });
    return new Map(all.map((m) => [m.merchant_key, m as MemoryLite]));
  }

  /**
   * First run for a business with history: learn from what people already
   * sorted, so an existing business doesn't start from zero.
   */
  async bootstrapMemory(businessId: string): Promise<number> {
    const rows: { description: string; account_id: string | null; tax_code_id: string | null; personal_category_id: string | null; is_personal: boolean; d: string }[] =
      await this.dataSource.query(
        `SELECT rt.description, ct.account_id, ct.tax_code_id, rt.personal_category_id, rt.is_personal,
                rt.transaction_date::text AS d
           FROM raw_transactions rt
           LEFT JOIN classified_transactions ct
             ON ct.raw_transaction_id = rt.id AND ct.is_split = false AND ct.is_transfer = false
          WHERE rt.business_id = $1
            AND (ct.id IS NOT NULL OR rt.personal_category_id IS NOT NULL)
            AND rt.transaction_date >= CURRENT_DATE - INTERVAL '2 years'
          ORDER BY rt.transaction_date ASC
          LIMIT 20000`,
        [businessId],
      );
    const memory = new Map<string, MemoryLite>();
    for (const r of rows) {
      const m = normalizeMerchant(r.description);
      if (!m.key) continue;
      const choice: Choice = r.account_id
        ? { kind: 'category', account_id: r.account_id, tax_code_id: r.tax_code_id }
        : { kind: 'personal', is_personal: true, personal_category_id: r.personal_category_id };
      const next = applyLearning(memory.get(m.key), m.key, m.display, choice, new Date(r.d));
      if (next) memory.set(m.key, next);
    }
    if (memory.size === 0) return 0;
    const entities = [...memory.values()].map((m) => this.memoryRepo.create({ business_id: businessId, ...m }));
    for (let i = 0; i < entities.length; i += 500) {
      await this.memoryRepo.createQueryBuilder().insert().values(entities.slice(i, i + 500)).orIgnore().execute();
    }
    this.logger.log(`Autopilot learned ${memory.size} merchants from history for business ${businessId}`);
    return memory.size;
  }

  private async lockRanges(businessId: string): Promise<Array<[string, string]>> {
    const fy: { s: string; e: string }[] = await this.dataSource.query(
      `SELECT start_date::text AS s, end_date::text AS e FROM fiscal_years WHERE business_id = $1 AND is_locked = true`,
      [businessId],
    );
    const hst: { s: string; e: string }[] = await this.dataSource.query(
      `SELECT period_start::text AS s, period_end::text AS e FROM hst_periods WHERE business_id = $1 AND status = 'locked'`,
      [businessId],
    );
    return [...fy, ...hst].map((r) => [r.s.slice(0, 10), r.e.slice(0, 10)] as [string, string]);
  }

  private static day(d: Date | string): string {
    return typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10);
  }

  private static inLocked(d: Date | string, ranges: Array<[string, string]>): boolean {
    const day = AutopilotService.day(d);
    return ranges.some(([s, e]) => day >= s && day <= e);
  }

  /** Counts that feed the safety rails. */
  async learningStats(businessId: string): Promise<{ confirmations: number; correctionRate: number; corrections90: number; total90: number }> {
    const [{ n }] = await this.dataSource.query(
      `SELECT (
          (SELECT COUNT(*) FROM classified_transactions WHERE business_id = $1 AND classified_by NOT IN ('autopilot', 'system'))
        + (SELECT COUNT(*) FROM raw_transactions WHERE business_id = $1 AND personal_category_id IS NOT NULL AND COALESCE(autopilot_action, '') <> 'auto_posted')
       )::int AS n`,
      [businessId],
    );
    const ev: { action: string; c: number }[] = await this.dataSource.query(
      `SELECT action, COUNT(*)::int AS c FROM autopilot_events
        WHERE business_id = $1 AND created_at >= now() - INTERVAL '90 days'
          AND action IN ('auto_posted', 'confirmed', 'corrected', 'undone')
        GROUP BY action`,
      [businessId],
    );
    const c = (a: string) => ev.find((e) => e.action === a)?.c ?? 0;
    const corrections = c('corrected') + c('undone');
    const total = c('auto_posted') + c('confirmed') + c('corrected');
    return { confirmations: Number(n), correctionRate: total ? corrections / total : 0, corrections90: corrections, total90: total };
  }

  private async buildCtx(businessId: string, ledger: boolean, candidates: RawTransaction[]): Promise<EngineCtx> {
    const [accounts, categories, rules, memory, vendors] = await Promise.all([
      this.accountRepo.find({ where: { business_id: businessId, is_active: true }, order: { account_code: 'ASC' } }),
      this.categoryRepo.find({ where: { business_id: businessId, is_active: true } }),
      this.ruleRepo.find({ where: { business_id: businessId, is_active: true } }),
      this.loadMemory(businessId),
      this.vendorRepo.find({ order: { match_priority: 'ASC' } }),
    ]);
    const ownerDraw = accounts.find((a) => a.account_subtype === AccountSubtype.OWNER_DRAW) ?? null;

    // Transfer pairs among waiting lines, plus waiting lines near them in time.
    const transfers = new Map<string, TransferPair>();
    if (ledger && candidates.length > 0) {
      const days = candidates.map((c) => AutopilotService.day(c.transaction_date)).sort();
      const pool: { id: string; amount: string; d: string; acct: string | null }[] = await this.dataSource.query(
        `SELECT id, amount, transaction_date::text AS d, source_ledger_account_id AS acct
           FROM raw_transactions
          WHERE business_id = $1 AND status = 'pending' AND is_personal = false
            AND transaction_date BETWEEN ($2::date - $4::int) AND ($3::date + $4::int)`,
        [businessId, days[0], days[days.length - 1], TRANSFER_WINDOW_DAYS],
      );
      const byId = new Map(candidates.map((c) => [c.id, c.source_ledger_account_id]));
      const pairs = findTransferPairs(pool.map((p) => ({
        id: p.id, amount: Number(p.amount), date: p.d, accountId: byId.get(p.id) ?? p.acct,
      })));
      for (const p of pairs) { transfers.set(p.outId, p); transfers.set(p.inId, p); }
    }

    const invoices = ledger
      ? await this.invoiceRepo.find({ where: { business_id: businessId, status: In(ACTIVE_INVOICE_STATUSES) } })
      : [];

    return {
      ledger,
      accounts: accounts.map((a) => ({ id: a.id, name: a.account_name, type: a.account_type, subtype: a.account_subtype })),
      categories: categories.map((c) => ({ id: c.id, name: c.name })),
      ownerDrawId: ownerDraw?.id ?? null,
      rules: rules as any,
      memory,
      vendors: vendors.map((v) => ({
        pattern: (v.vendor_pattern ?? '').trim().toLowerCase().replace(/\s+/g, ' '),
        display: v.vendor_display,
        hint: v.category_hint,
        isPersonal: !!v.default_is_personal,
        confidence: v.confidence,
      })),
      transfers,
      invoices: invoices.map((i) => ({ id: i.id, clientName: i.client_name, balanceDue: Number(i.balance_due), issueDate: i.issue_date })),
      now: new Date(),
    };
  }

  private toEngineTx(r: RawTransaction): EngineTx {
    return {
      id: r.id,
      description: r.description,
      amount: Number(r.amount),
      date: r.transaction_date,
      merchantKey: r.merchant_key ?? '',
      sourceAccountId: r.source_ledger_account_id,
      plaidAccountId: r.plaid_account_id,
      plaidCategory: r.plaid_category,
    };
  }

  // ── The run ───────────────────────────────────────────────────────────────

  /**
   * Sort waiting transactions. Called by the import and bank-sync jobs, and
   * from "Run Autopilot now". Only lines Autopilot hasn't looked at yet are
   * processed unless ids are given.
   */
  async run(businessId: string, opts: { rawIds?: string[]; importBatchId?: string; force?: boolean } = {}): Promise<RunResult> {
    const result: RunResult = { processed: 0, auto_posted: 0, suggested: 0, review: 0, ai_calls: 0 };
    const settings = await this.getSettings(businessId);
    const { plan, sub } = await this.planOf(businessId);
    if (plan && !hasFeature(plan, 'auto_categories')) return result;
    const ledger = await this.hasLedger(businessId);

    const qb = this.rawRepo.createQueryBuilder('rt')
      .where('rt.business_id = :businessId', { businessId })
      .andWhere('rt.status = :pending', { pending: RawTransactionStatus.PENDING })
      .andWhere('rt.personal_category_id IS NULL')
      .orderBy('rt.transaction_date', 'ASC')
      .take(RUN_LIMIT);
    if (opts.rawIds?.length) qb.andWhere('rt.id IN (:...ids)', { ids: opts.rawIds });
    else if (opts.importBatchId) qb.andWhere('rt.import_batch_id = :b', { b: opts.importBatchId });
    if (!opts.force) qb.andWhere('rt.autopilot_action IS NULL');
    const rows = await qb.getMany();
    if (rows.length === 0) return result;

    // Merchant keys and the bank → ledger link.
    const links = ledger ? await this.bankLinks.ensureLinks(businessId) : new Map<string, string>();
    const allAccounts = ledger ? await this.accountRepo.find({ where: { business_id: businessId } }) : [];
    for (const r of rows) {
      const m = normalizeMerchant(r.description);
      r.merchant_key = m.key || null;
      r.merchant_display = m.display || null;
      if (ledger && !r.source_ledger_account_id) r.source_ledger_account_id = this.bankLinks.resolveSync(r, links, allAccounts);
    }

    const ctx = await this.buildCtx(businessId, ledger, rows);
    const locks = await this.lockRanges(businessId);
    const stats = await this.learningStats(businessId);

    // First pass without AI.
    const signalsById = new Map<string, Signal[]>();
    for (const r of rows) signalsById.set(r.id, gatherSignals(this.toEngineTx(r), ctx));

    // Batched AI for merchants nothing else knows.
    if (settings.mode !== 'off') {
      const unknown = new Map<string, AiMerchantInput>();
      for (const r of rows) {
        const combined = combineSignals(signalsById.get(r.id)!);
        if (combined.score >= 60 || !r.merchant_key) continue;
        const entry = unknown.get(r.merchant_key) ?? { key: r.merchant_key, display: r.merchant_display ?? r.merchant_key, samples: [] };
        if (entry.samples.length < 3) entry.samples.push({ description: r.description, amount: Number(r.amount) });
        unknown.set(r.merchant_key, entry);
      }
      if (unknown.size > 0) {
        const answers = await this.runAi(businessId, sub, [...unknown.values()], ctx, rows[0].id).catch((err) => {
          this.logger.warn(`Autopilot AI skipped for ${businessId}: ${(err as Error).message}`);
          return { answers: new Map(), calls: 0 };
        });
        result.ai_calls = answers.calls;
        for (const r of rows) {
          const a = r.merchant_key ? answers.answers.get(r.merchant_key) : undefined;
          if (a) signalsById.set(r.id, gatherSignals(this.toEngineTx(r), ctx, a));
        }
      }
    }

    // Decide and act.
    for (const r of rows) {
      result.processed++;
      const combined = combineSignals(signalsById.get(r.id)!);
      const mem = r.merchant_key ? ctx.memory.get(r.merchant_key) : undefined;
      const decision = decideAction({
        mode: settings.mode,
        combined,
        amountAbs: Math.abs(Number(r.amount)),
        merchantConfirmations: mem?.confirmations ?? 0,
        merchantCorrections: mem?.corrections ?? 0,
        locked: AutopilotService.inLocked(r.transaction_date, locks),
        sourceAccountKnown: !ledger || !!r.source_ledger_account_id || combined.winner?.choice.kind === 'personal',
        businessConfirmations: stats.confirmations,
        correctionRate: stats.correctionRate,
      });

      const choice = combined.winner?.choice ?? null;
      this.writeSuggestion(r, combined.score, choice, combined.sources, decision.held, combined.winner?.detail ?? null);
      r.autopilot_action = decision.action === 'auto_post' ? 'auto_posted' : decision.action;

      let jeId: string | null = null;
      if (decision.action === 'auto_post' && choice) {
        try {
          await this.rawRepo.save(r);
          jeId = await this.execute(businessId, r, choice, AUTOPILOT_USER, ledger);
          result.auto_posted++;
          if (choice.rule_id) await this.bumpRule(choice.rule_id);
          await this.logEvent(businessId, r.id, r.merchant_key, 'auto_posted', { score: combined.score, sources: combined.sources, journalEntryId: jeId, detail: { choice } });
          continue;
        } catch (err) {
          r.autopilot_action = 'suggest';
          r.autopilot_held = [...(r.autopilot_held ?? []), `Couldn't post: ${(err as Error).message}`.slice(0, 200)];
          decision.action = 'suggest';
        }
      }

      await this.rawRepo.save(r);
      if (decision.action === 'suggest') result.suggested++;
      else result.review++;
      await this.logEvent(businessId, r.id, r.merchant_key, decision.action === 'suggest' ? 'suggested' : 'review', {
        score: combined.score, sources: combined.sources, detail: decision.held.length ? { held: decision.held } : null,
      });
    }

    this.logger.log(`Autopilot ${businessId}: ${JSON.stringify(result)}`);
    return result;
  }

  private writeSuggestion(r: RawTransaction, score: number, choice: Choice | null, sources: string[], held: string[], detail: string | null) {
    r.autopilot_score = score;
    r.autopilot_sources = sources;
    r.autopilot_held = held.length ? held : null;
    r.smart_match_at = new Date();
    r.smart_match_reasoning = detail;
    r.smart_match_source = sources[0] ?? null;
    r.smart_match_confidence = choice ? confidenceLabel(score) : null;
    r.smart_match_status = choice ? 'suggested' : null;
    r.suggested_kind = choice?.kind ?? null;
    r.suggested_account_id = choice?.kind === 'category' || choice?.kind === 'split' ? choice.account_id ?? null : null;
    r.suggested_tax_code_id = choice?.tax_code_id ?? null;
    r.suggested_is_personal = choice?.is_personal ?? null;
    r.suggested_personal_category_id = choice?.personal_category_id ?? null;
    r.suggested_business_pct = choice?.business_pct ?? null;
    r.suggested_transfer_raw_id = choice?.transfer_raw_id ?? null;
    r.suggested_transfer_account_id = choice?.transfer_account_id ?? null;
    r.suggested_invoice_id = choice?.invoice_id ?? null;
    r.suggested_rule_id = choice?.rule_id ?? null;
  }

  /** The suggestion stored on a row, as a Choice. */
  static storedChoice(r: RawTransaction): Choice | null {
    if (!r.suggested_kind) return null;
    return {
      kind: r.suggested_kind as Choice['kind'],
      account_id: r.suggested_account_id,
      tax_code_id: r.suggested_tax_code_id,
      is_personal: r.suggested_is_personal,
      personal_category_id: r.suggested_personal_category_id,
      business_pct: r.suggested_business_pct,
      transfer_raw_id: r.suggested_transfer_raw_id,
      transfer_account_id: r.suggested_transfer_account_id,
      invoice_id: r.suggested_invoice_id,
      rule_id: r.suggested_rule_id,
    };
  }

  private async runAi(
    businessId: string,
    sub: Subscription | null,
    merchants: AiMerchantInput[],
    ctx: EngineCtx,
    anyRawId: string,
  ): Promise<{ answers: Map<string, any>; calls: number }> {
    const cap = aiCallCap(sub);
    const used = await this.auditService.countAiCallsThisMonth(businessId);
    let left = Math.max(0, cap - used);
    const answers = new Map<string, any>();
    let calls = 0;

    const examples = [...ctx.memory.values()]
      .filter((m) => m.corrections === 0)
      .sort((a, b) => b.confirmations - a.confirmations)
      .slice(0, 40)
      .map((m) => {
        const acct = ctx.accounts.find((a) => a.id === m.account_id);
        const cat = ctx.categories.find((c) => c.id === m.personal_category_id);
        const choice = m.choice_kind === 'personal' ? cat?.name : acct ? acct.name : null;
        return choice ? { merchant: m.display_name, choice } : null;
      })
      .filter(Boolean) as { merchant: string; choice: string }[];

    const aiCtx = {
      ledger: ctx.ledger,
      accounts: (await this.accountRepo.find({ where: { business_id: businessId, is_active: true }, order: { account_code: 'ASC' } }))
        .filter((a) => ['revenue', 'expense', 'equity', 'asset'].includes(a.account_type))
        .map((a) => ({ id: a.id, code: a.account_code, name: a.account_name, type: a.account_type })),
      categories: ctx.categories,
      examples,
    };

    for (let i = 0; i < merchants.length && left > 0; i += AI_BATCH_SIZE) {
      const batch = merchants.slice(i, i + AI_BATCH_SIZE);
      const res = await this.ai.classifyBatch(batch, aiCtx);
      calls++;
      left--;
      // One AI-cap unit per call: recorded once against the first line of the run.
      await this.auditService.recordSuggestion(businessId, anyRawId, 'ai', 'batch', true);
      for (const [k, v] of res) answers.set(k, v);
    }
    return { answers, calls };
  }

  // ── Executing a choice ────────────────────────────────────────────────────

  /**
   * Post (or file) one transaction the way the choice says.
   * Returns the journal entry id when one was created.
   */
  async execute(businessId: string, r: RawTransaction, choice: Choice, userId: string, ledger: boolean): Promise<string | null> {
    if (r.status === RawTransactionStatus.POSTED) throw new BadRequestException('Already posted');
    const method = userId === AUTOPILOT_USER ? ClassificationMethod.AUTO : ClassificationMethod.MANUAL;
    if (ledger && choice.kind !== 'personal' && choice.kind !== 'ignore') {
      const locks = await this.lockRanges(businessId);
      if (AutopilotService.inLocked(r.transaction_date, locks)) {
        throw new BadRequestException('This date is in a locked fiscal year or HST period');
      }
    }

    switch (choice.kind) {
      case 'ignore': {
        await this.rawRepo.update(r.id, { status: RawTransactionStatus.IGNORED });
        return null;
      }
      case 'personal': {
        if (!choice.personal_category_id && ledger) throw new BadRequestException('Choose a spending category');
        await this.rawRepo.update(r.id, { is_personal: true, personal_category_id: choice.personal_category_id ?? null });
        return null;
      }
      case 'category': {
        if (!ledger) throw new BadRequestException('Your plan sorts personal spending only');
        if (!choice.account_id) throw new BadRequestException('Choose an account');
        const source = r.source_ledger_account_id ?? (await this.bankLinks.resolve(businessId, r));
        if (!source) throw new BadRequestException('Link this bank account to a ledger account first');
        const existing = await this.classifiedRepo.findOne({ where: { raw_transaction_id: r.id, business_id: businessId } });
        if (existing && !existing.is_posted) await this.classifiedRepo.delete(existing.id);
        const ct = await this.classificationService.classify({
          businessId,
          rawTransactionId: r.id,
          accountId: choice.account_id,
          sourceAccountId: source,
          classificationMethod: method,
          taxCodeId: choice.tax_code_id ?? undefined,
          classifiedBy: userId,
        } as any);
        await this.rawRepo.update(r.id, { status: RawTransactionStatus.CLASSIFIED, source_ledger_account_id: source });
        const direction = r.source === RawTransactionSource.PLAID ? (Number(r.amount) > 0 ? 'in' : 'out') : undefined;
        try {
          const je = await this.classificationService.postClassifiedTransaction(businessId, ct.id, source, userId, direction);
          return je.id;
        } catch (err) {
          // Leave it as it was so nothing is half-done.
          await this.classifiedRepo.delete(ct.id);
          await this.rawRepo.update(r.id, { status: RawTransactionStatus.PENDING });
          throw err;
        }
      }
      case 'split': {
        if (!ledger) throw new BadRequestException('Your plan sorts personal spending only');
        const source = r.source_ledger_account_id ?? (await this.bankLinks.resolve(businessId, r));
        if (!source) throw new BadRequestException('Link this bank account to a ledger account first');
        const abs = Math.abs(Number(r.amount));
        let splits: { account_id?: string; amount: number; tax_code_id?: string; is_personal?: boolean }[];
        if (choice.split && choice.split.length > 0) {
          let used = 0;
          splits = choice.split.map((l, i) => {
            const amt = i === choice.split!.length - 1 ? +(abs - used).toFixed(2) : +((abs * l.pct) / 100).toFixed(2);
            used += amt;
            return { account_id: l.account_id, amount: amt, tax_code_id: l.tax_code_id ?? undefined };
          });
        } else {
          const pct = Math.min(99, Math.max(1, Number(choice.business_pct)));
          const biz = +((abs * pct) / 100).toFixed(2);
          splits = [
            { account_id: choice.account_id!, amount: biz, tax_code_id: choice.tax_code_id ?? undefined },
            { amount: +(abs - biz).toFixed(2), is_personal: true },
          ];
        }
        splits = splits.filter((s) => s.amount > 0);
        const je = await this.splitService.postSplitTransaction(businessId, r.id, { source_account_id: source, source_type: 'business', splits } as any, userId);
        return (je as any)?.id ?? null;
      }
      case 'transfer': {
        if (!ledger) throw new BadRequestException('Your plan sorts personal spending only');
        const here = r.source_ledger_account_id ?? (await this.bankLinks.resolve(businessId, r));
        if (!here) throw new BadRequestException('Link this bank account to a ledger account first');
        let other = choice.transfer_account_id ?? null;
        let otherRaw: RawTransaction | null = null;
        if (choice.transfer_raw_id) {
          otherRaw = await this.rawRepo.findOne({ where: { id: choice.transfer_raw_id, business_id: businessId } });
          if (otherRaw && otherRaw.status === RawTransactionStatus.POSTED) otherRaw = null;
          if (otherRaw) other = otherRaw.source_ledger_account_id ?? (await this.bankLinks.resolve(businessId, otherRaw)) ?? other;
        }
        if (!other) throw new BadRequestException('Choose the other account');
        const out = Number(r.amount) < 0;
        // Always post from the money-out leg: credit where it left, debit where it went.
        const primary = out ? r : otherRaw ?? r;
        const sourceAcct = out ? here : other;
        const destAcct = out ? other : here;
        const je = await this.transferService.markAsTransfer(
          businessId,
          primary.id,
          { source_account_id: sourceAcct, destination_account_id: destAcct } as any,
          userId,
          primary.id === r.id ? otherRaw?.id ?? null : r.id,
        );
        return je.id;
      }
      case 'invoice': {
        if (!ledger) throw new BadRequestException('Your plan sorts personal spending only');
        if (!choice.invoice_id) throw new BadRequestException('Choose the invoice');
        const bank = r.source_ledger_account_id ?? (await this.bankLinks.resolve(businessId, r));
        if (!bank) throw new BadRequestException('Link this bank account to a ledger account first');
        const revenue = await this.accountRepo.findOne({ where: { business_id: businessId, account_type: 'revenue' as any, is_active: true }, order: { account_code: 'ASC' } });
        if (!revenue) throw new BadRequestException('Add a revenue account first');
        const amount = Math.abs(Number(r.amount));
        const inv = await this.invoiceService.recordPayment(businessId, choice.invoice_id, {
          amount, payment_date: AutopilotService.day(r.transaction_date), bank_account_id: bank, revenue_account_id: revenue.id,
          notes: `Matched to bank deposit: ${r.description}`.slice(0, 250),
        } as any, userId);
        const jeId = inv.linked_journal_entry_id ?? null;
        await this.classifiedRepo.save(this.classifiedRepo.create({
          business_id: businessId, raw_transaction_id: r.id, classification_method: method, account_id: revenue.id,
          classified_by: userId, is_posted: true, posted_journal_entry_id: jeId, source_account_id: bank,
        }));
        await this.rawRepo.update(r.id, { status: RawTransactionStatus.POSTED, source_ledger_account_id: bank });
        return jeId;
      }
    }
    return null;
  }

  // ── Confirm / correct ─────────────────────────────────────────────────────

  async confirm(businessId: string, rawId: string, userId: string, override?: Choice | null): Promise<ConfirmResult> {
    const r = await this.rawRepo.findOne({ where: { id: rawId, business_id: businessId } });
    if (!r) throw new NotFoundException('Transaction not found');
    if (r.status !== RawTransactionStatus.PENDING && r.status !== RawTransactionStatus.CLASSIFIED) {
      throw new BadRequestException('This transaction is already done');
    }
    if (!r.merchant_key) {
      const m = normalizeMerchant(r.description);
      r.merchant_key = m.key || null;
      r.merchant_display = m.display || null;
      await this.rawRepo.update(r.id, { merchant_key: r.merchant_key, merchant_display: r.merchant_display });
    }
    const suggested = AutopilotService.storedChoice(r);
    const choice = override ?? suggested;
    if (!choice) throw new BadRequestException('Choose what this is');
    const ledger = await this.hasLedger(businessId);
    if (r.status === RawTransactionStatus.CLASSIFIED) {
      await this.classifiedRepo.delete({ raw_transaction_id: r.id, business_id: businessId, is_posted: false });
      await this.rawRepo.update(r.id, { status: RawTransactionStatus.PENDING });
      r.status = RawTransactionStatus.PENDING;
    }

    const jeId = await this.execute(businessId, r, choice, userId, ledger);
    const corrected = !!suggested && !sameChoice(suggested, choice);
    await this.rawRepo.update(r.id, { autopilot_action: corrected ? 'corrected' : 'confirmed' });
    await this.logEvent(businessId, r.id, r.merchant_key, corrected ? 'corrected' : 'confirmed', {
      score: r.autopilot_score, sources: r.autopilot_sources, journalEntryId: jeId, userId,
      detail: corrected ? { suggested, choice } : { choice },
    });
    await this.auditService.recordResolution({ rawTransactionId: r.id, businessId, wasAccepted: !corrected, wasOverridden: corrected, overrideAccountId: corrected ? choice.account_id ?? null : null });
    if (choice.rule_id) await this.bumpRule(choice.rule_id);

    const learned = await this.learn(businessId, r, choice);
    if (corrected) await this.checkPause(businessId);

    const similar = r.merchant_key
      ? await this.rawRepo.count({ where: { business_id: businessId, merchant_key: r.merchant_key, status: RawTransactionStatus.PENDING, personal_category_id: IsNull() } })
      : 0;
    return { ok: true, journal_entry_id: jeId, ask_always: learned.askAlways, similar_count: similar, rule_created: learned.ruleCreated };
  }

  /** Update memory; create a rule after 3 identical choices; maybe ask "always?". */
  private async learn(businessId: string, r: RawTransaction, choice: Choice): Promise<{ askAlways: ConfirmResult['ask_always']; ruleCreated: ConfirmResult['rule_created'] }> {
    const none = { askAlways: null, ruleCreated: null };
    if (!r.merchant_key || choice.kind === 'invoice') return none;
    const prev = await this.memoryRepo.findOne({ where: { business_id: businessId, merchant_key: r.merchant_key } });
    const next = applyLearning(prev ?? undefined, r.merchant_key, r.merchant_display ?? r.merchant_key, choice, new Date());
    if (!next) return none;
    const saved = await this.memoryRepo.save(prev ? Object.assign(prev, next) : this.memoryRepo.create({ business_id: businessId, ...next }));

    const hasRule = await this.ruleRepo
      .createQueryBuilder('r')
      .where('r.business_id = :businessId', { businessId })
      .andWhere('r.is_active = true')
      .andWhere(`r.conditions ->> 'merchant' = :m`, { m: r.merchant_key })
      .getCount();
    if (hasRule > 0 || (choice.kind === 'transfer' && !choice.transfer_account_id)) return none;

    // Only for merchants that were never corrected — a mixed merchant stays a suggestion.
    if (saved.same_choice_streak >= AUTO_RULE_STREAK && saved.corrections === 0) {
      const rule = await this.createRuleFromChoice(businessId, r.merchant_key, saved.display_name, choice, 'auto', AUTOPILOT_USER);
      if (rule) {
        await this.logEvent(businessId, r.id, r.merchant_key, 'rule_created', { detail: { rule_id: rule.id, name: rule.name } });
        return { askAlways: null, ruleCreated: { id: rule.id, name: rule.name } };
      }
    }
    if (saved.same_choice_streak >= 1 && !saved.always_asked) {
      await this.memoryRepo.update(saved.id, { always_asked: true });
      return { askAlways: { merchant_key: r.merchant_key, merchant: saved.display_name, choice }, ruleCreated: null };
    }
    return none;
  }

  private async checkPause(businessId: string): Promise<void> {
    const settings = await this.getSettings(businessId);
    if (settings.mode !== 'auto') return;
    const s = await this.learningStats(businessId);
    if (!shouldPause(s.total90 - s.corrections90, s.corrections90)) return;
    const pct = Math.round(s.correctionRate * 100);
    const reason = `Autopilot switched to Suggest only because ${pct}% of its recent answers were corrected. Turn Auto-post back on in Settings when you're ready.`;
    await this.writeSettings(businessId, { mode: 'suggest', paused_reason: reason, paused_at: new Date().toISOString() });
    await this.logEvent(businessId, null, null, 'paused', { detail: { reason, correction_rate: s.correctionRate } });
  }

  /** Other waiting lines from the same merchant. */
  async similar(businessId: string, rawId: string) {
    const r = await this.rawRepo.findOne({ where: { id: rawId, business_id: businessId } });
    if (!r) throw new NotFoundException('Transaction not found');
    const key = r.merchant_key ?? normalizeMerchant(r.description).key;
    if (!key) return { merchant_key: null, items: [] };
    const items = await this.rawRepo.find({
      where: { business_id: businessId, merchant_key: key, status: RawTransactionStatus.PENDING, personal_category_id: IsNull() },
      order: { transaction_date: 'DESC' },
      take: 200,
      select: ['id', 'transaction_date', 'description', 'amount'],
    });
    return { merchant_key: key, items: items.filter((i) => i.id !== rawId) };
  }

  /** "Apply to N similar": same choice for the other waiting lines from this merchant. */
  async applyToSimilar(businessId: string, rawId: string, userId: string, choice: Choice, ids?: string[]) {
    const { items } = await this.similar(businessId, rawId);
    const targets = ids?.length ? items.filter((i) => ids.includes(i.id)) : items;
    let done = 0;
    const errors: string[] = [];
    for (const t of targets) {
      try {
        await this.confirm(businessId, t.id, userId, { ...choice, transfer_raw_id: null, invoice_id: null });
        done++;
      } catch (err) {
        errors.push(`${t.description}: ${(err as Error).message}`);
      }
    }
    return { done, failed: errors.length, errors: errors.slice(0, 10) };
  }

  // ── Undo ──────────────────────────────────────────────────────────────────

  /**
   * Undo a post: a reversing journal entry dated like the original (so the
   * period nets to zero), the line goes back to waiting, and the merchant
   * learns from it.
   */
  async undo(businessId: string, rawId: string, userId: string): Promise<{ ok: true; reversal_id: string | null }> {
    const r = await this.rawRepo.findOne({ where: { id: rawId, business_id: businessId } });
    if (!r) throw new NotFoundException('Transaction not found');

    // Personal-only filing (no ledger).
    if (r.status === RawTransactionStatus.PENDING && r.personal_category_id) {
      await this.rawRepo.update(r.id, { personal_category_id: null, autopilot_action: 'review' });
      await this.afterUndo(businessId, r, null, userId);
      return { ok: true, reversal_id: null };
    }
    if (r.status === RawTransactionStatus.IGNORED) {
      await this.rawRepo.update(r.id, { status: RawTransactionStatus.PENDING, autopilot_action: 'review' });
      await this.afterUndo(businessId, r, null, userId);
      return { ok: true, reversal_id: null };
    }
    if (r.status !== RawTransactionStatus.POSTED) throw new BadRequestException('Nothing to undo');

    const ct = await this.classifiedRepo.findOne({ where: { raw_transaction_id: r.id, business_id: businessId } });
    if (!ct?.posted_journal_entry_id) throw new BadRequestException('This post can’t be undone here — open it in Journal entries');
    const original = await this.dataSource.getRepository(JournalEntry).findOne({ where: { id: ct.posted_journal_entry_id, business_id: businessId }, relations: ['lines'] });
    if (!original) throw new BadRequestException('Journal entry not found');
    if (original.reference_type === 'invoice_payment') throw new BadRequestException('Invoice payments are changed from the invoice');

    const locks = await this.lockRanges(businessId);
    if (AutopilotService.inLocked(original.entry_date, locks)) throw new BadRequestException('This date is in a locked period, so it can’t be undone');

    const reversalId = await this.dataSource.transaction(async (m) => {
      const rev = await m.save(JournalEntry, m.create(JournalEntry, {
        business_id: businessId,
        entry_date: original.entry_date,
        description: `Undo: ${original.description}`.slice(0, 1000),
        reference_type: 'autopilot_undo',
        reference_id: original.id,
        status: JournalEntryStatus.POSTED,
        created_by: userId,
        posted_by: userId,
        posted_at: new Date(),
        notes: 'Reversed from Autopilot',
      }));
      const taxTx = await m.find(TaxTransaction, { where: { journal_line_id: In(original.lines.map((l) => l.id)) } });
      for (const l of [...original.lines].sort((a, b) => a.line_number - b.line_number)) {
        const nl = await m.save(JournalLine, m.create(JournalLine, {
          business_id: businessId,
          journal_entry_id: rev.id,
          line_number: l.line_number,
          account_id: l.account_id,
          debit_amount: Number(l.credit_amount),
          credit_amount: Number(l.debit_amount),
          description: `Undo: ${l.description ?? ''}`.slice(0, 500),
          is_tax_line: l.is_tax_line,
          tax_code_id: l.tax_code_id,
          related_line_id: l.id,
        }));
        for (const t of taxTx.filter((x) => x.journal_line_id === l.id)) {
          await m.save(TaxTransaction, m.create(TaxTransaction, {
            business_id: businessId, journal_line_id: nl.id, tax_code_id: t.tax_code_id,
            net_amount: -Number(t.net_amount), tax_amount: -Number(t.tax_amount), gross_amount: -Number(t.gross_amount),
          }));
        }
      }
      // Every line that the original entry covered goes back to waiting.
      const covered = await m.find(ClassifiedTransaction, {
        where: [
          { business_id: businessId, posted_journal_entry_id: original.id },
          { business_id: businessId, transfer_pair_id: ct.id },
          ...(ct.transfer_pair_id ? [{ business_id: businessId, id: ct.transfer_pair_id }] : []),
        ],
      });
      const rawIds = [...new Set([r.id, ...covered.map((c) => c.raw_transaction_id)])];
      await m.delete(ClassifiedTransaction, { business_id: businessId, raw_transaction_id: In(rawIds) });
      await m.delete(TransactionSplit, { business_id: businessId, raw_transaction_id: In(rawIds) });
      await m.update(RawTransaction, { id: In(rawIds), business_id: businessId }, { status: RawTransactionStatus.PENDING, autopilot_action: 'review' });
      return rev.id;
    });

    await this.afterUndo(businessId, r, reversalId, userId);
    return { ok: true, reversal_id: reversalId };
  }

  private async afterUndo(businessId: string, r: RawTransaction, reversalId: string | null, userId: string) {
    await this.logEvent(businessId, r.id, r.merchant_key, 'undone', { journalEntryId: reversalId, userId, detail: { by: userId } });
    if (r.merchant_key) {
      const prev = await this.memoryRepo.findOne({ where: { business_id: businessId, merchant_key: r.merchant_key } });
      const next = applyUndo(prev ?? undefined);
      if (prev && next) await this.memoryRepo.save(Object.assign(prev, next));
    }
    await this.checkPause(businessId);
  }

  // ── Rules from merchants ──────────────────────────────────────────────────

  async createRuleFromChoice(businessId: string, merchantKey: string, display: string, choice: Choice, source: 'manual' | 'auto', userId: string): Promise<AutopilotRule | null> {
    const actions: RuleActions = {};
    switch (choice.kind) {
      case 'category': actions.account_id = choice.account_id; actions.tax_code_id = choice.tax_code_id ?? null; break;
      case 'personal': actions.is_personal = true; actions.personal_category_id = choice.personal_category_id; break;
      case 'split':
        if (choice.split?.length) actions.split = choice.split;
        else { actions.account_id = choice.account_id; actions.business_pct = choice.business_pct; actions.tax_code_id = choice.tax_code_id ?? null; }
        break;
      case 'transfer': if (!choice.transfer_account_id) return null; actions.transfer_account_id = choice.transfer_account_id; break;
      case 'ignore': actions.ignore = true; break;
      default: return null;
    }
    const conditions: RuleConditions = { merchant: merchantKey };
    return this.ruleRepo.save(this.ruleRepo.create({
      business_id: businessId, name: display || merchantKey, conditions, actions, priority: 100, source, is_active: true, created_by: userId,
    }));
  }

  private async bumpRule(ruleId: string) {
    await this.ruleRepo.increment({ id: ruleId }, 'match_count', 1).catch(() => undefined);
    await this.ruleRepo.update(ruleId, { last_matched_at: new Date() }).catch(() => undefined);
  }

  // ── Read models ───────────────────────────────────────────────────────────

  /** Exceptions-only review: suggestions grouped by merchant, unknowns, recent auto-posts. */
  async review(businessId: string) {
    const rows = await this.rawRepo.find({
      where: { business_id: businessId, status: RawTransactionStatus.PENDING, personal_category_id: IsNull() },
      order: { transaction_date: 'DESC' },
      take: 1000,
    });
    const accounts = await this.accountRepo.find({ where: { business_id: businessId } });
    const categories = await this.categoryRepo.find({ where: { business_id: businessId } });
    const acctName = new Map(accounts.map((a) => [a.id, `${a.account_code} ${a.account_name}`]));
    const catName = new Map(categories.map((c) => [c.id, c.name]));

    const label = (c: Choice | null): string | null => {
      if (!c) return null;
      switch (c.kind) {
        case 'category': return acctName.get(c.account_id ?? '') ?? 'Account';
        case 'personal': return `Personal · ${catName.get(c.personal_category_id ?? '') ?? 'spending'}`;
        case 'split': return c.split?.length ? 'Split' : `${c.business_pct}% ${acctName.get(c.account_id ?? '') ?? ''} · rest personal`;
        case 'transfer': return `Transfer · ${acctName.get(c.transfer_account_id ?? '') ?? 'your other account'}`;
        case 'invoice': return 'Invoice payment';
        case 'ignore': return 'Ignore';
      }
    };

    type Group = { merchant_key: string; merchant: string; count: number; total: number; score: number; choice: Choice | null; choice_label: string | null; held: string[]; reason: string | null; ids: string[]; latest: { id: string; date: string; description: string; amount: number } };
    const suggestions = new Map<string, Group>();
    const unknown = new Map<string, Group>();
    for (const r of rows) {
      const choice = AutopilotService.storedChoice(r);
      const key = `${r.merchant_key ?? r.description}|${choice ? JSON.stringify([choice.kind, choice.account_id, choice.personal_category_id, choice.business_pct, choice.transfer_account_id, choice.invoice_id]) : ''}`;
      const target = choice && (r.autopilot_score ?? 0) >= 60 ? suggestions : unknown;
      const g = target.get(key) ?? {
        merchant_key: r.merchant_key ?? '', merchant: r.merchant_display ?? r.description, count: 0, total: 0,
        score: r.autopilot_score ?? 0, choice, choice_label: label(choice), held: r.autopilot_held ?? [], reason: r.smart_match_reasoning,
        ids: [], latest: { id: r.id, date: AutopilotService.day(r.transaction_date), description: r.description, amount: Number(r.amount) },
      };
      g.count++;
      g.total = +(g.total + Number(r.amount)).toFixed(2);
      g.ids.push(r.id);
      target.set(key, g);
    }

    const recent = await this.dataSource.query(
      `SELECT DISTINCT ON (e.raw_transaction_id) e.raw_transaction_id AS id, e.created_at, e.score, rt.description, rt.amount,
              rt.transaction_date::text AS date, rt.merchant_display, rt.status, e.detail
         FROM autopilot_events e JOIN raw_transactions rt ON rt.id = e.raw_transaction_id
        WHERE e.business_id = $1 AND e.action = 'auto_posted' AND e.created_at >= now() - INTERVAL '14 days'
          AND rt.autopilot_action = 'auto_posted'
        ORDER BY e.raw_transaction_id, e.created_at DESC`,
      [businessId],
    );
    const recentItems = (recent as any[])
      .sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at))
      .slice(0, 50)
      .map((x) => ({ id: x.id, date: x.date, description: x.description, merchant: x.merchant_display ?? x.description, amount: Number(x.amount), score: x.score, choice_label: label(x.detail?.choice ?? null), can_undo: x.status === 'posted' || x.status === 'pending' || x.status === 'ignored' }));

    const sortGroups = (m: Map<string, Group>) => [...m.values()].sort((a, b) => b.count - a.count || Math.abs(b.total) - Math.abs(a.total));
    return {
      settings: await this.getSettings(businessId),
      suggestions: sortGroups(suggestions),
      unknown: sortGroups(unknown),
      auto_posted: recentItems,
      waiting: rows.length,
    };
  }

  async stats(businessId: string) {
    const ev: { action: string; c: number }[] = await this.dataSource.query(
      `SELECT action, COUNT(*)::int AS c FROM autopilot_events
        WHERE business_id = $1 AND created_at >= now() - INTERVAL '30 days'
          AND action IN ('auto_posted', 'confirmed', 'corrected', 'undone')
        GROUP BY action`,
      [businessId],
    );
    const c = (a: string) => ev.find((e) => e.action === a)?.c ?? 0;
    const handled = c('auto_posted') + c('confirmed') + c('corrected');
    const learning = await this.learningStats(businessId);
    const [{ waiting }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS waiting FROM raw_transactions WHERE business_id = $1 AND status = 'pending' AND personal_category_id IS NULL`,
      [businessId],
    );
    const rules = await this.ruleRepo.count({ where: { business_id: businessId, is_active: true } });
    const merchants = await this.memoryRepo.count({ where: { business_id: businessId } });
    return {
      settings: await this.getSettings(businessId),
      automation_pct: handled ? Math.round((c('auto_posted') / handled) * 100) : null,
      correction_pct: handled ? Math.round(((c('corrected') + c('undone')) / handled) * 1000) / 10 : null,
      auto_posted_30d: c('auto_posted'),
      confirmed_30d: c('confirmed'),
      corrected_30d: c('corrected') + c('undone'),
      waiting: Number(waiting),
      learning: { confirmations: learning.confirmations, needed: LEARNING_CONFIRMATIONS, done: learning.confirmations >= LEARNING_CONFIRMATIONS },
      rules,
      merchants_known: merchants,
    };
  }

  /** Weekly summary: what Autopilot did in the last 7 days. */
  async summary(businessId: string) {
    const since = new Date(Date.now() - 7 * 86_400_000);
    const top: { merchant: string; c: number; total: string }[] = await this.dataSource.query(
      `SELECT COALESCE(rt.merchant_display, rt.description) AS merchant, COUNT(*)::int AS c, SUM(rt.amount) AS total
         FROM autopilot_events e JOIN raw_transactions rt ON rt.id = e.raw_transaction_id
        WHERE e.business_id = $1 AND e.action = 'auto_posted' AND e.created_at >= $2
        GROUP BY 1 ORDER BY 2 DESC LIMIT 5`,
      [businessId, since],
    );
    const counts: { action: string; c: number }[] = await this.dataSource.query(
      `SELECT action, COUNT(*)::int AS c FROM autopilot_events WHERE business_id = $1 AND created_at >= $2 GROUP BY action`,
      [businessId, since],
    );
    const c = (a: string) => counts.find((x) => x.action === a)?.c ?? 0;
    const newRules = await this.ruleRepo.find({ where: { business_id: businessId, source: 'auto', created_at: MoreThanOrEqual(since) }, order: { created_at: 'DESC' }, take: 10 });
    const accounts = await this.accountRepo.find({ where: { business_id: businessId } });
    const name = (id: string) => accounts.find((a) => a.id === id)?.account_name ?? 'account';
    const st = await this.stats(businessId);
    return {
      since: since.toISOString(),
      auto_posted: c('auto_posted'),
      confirmed: c('confirmed'),
      corrected: c('corrected') + c('undone'),
      waiting: st.waiting,
      automation_pct: st.automation_pct,
      top_merchants: top.map((t) => ({ merchant: t.merchant, count: t.c, total: Number(t.total) })),
      new_rules: newRules.map((r) => ({ id: r.id, name: r.name, when: describeRule(r.conditions, name), then: r.actions.account_id ? name(r.actions.account_id) : r.actions.ignore ? 'Ignore' : r.actions.transfer_account_id ? 'Transfer' : 'Personal' })),
    };
  }

  /** Platform admin: automation and correction rates across businesses (30 days). */
  async adminMetrics() {
    const rows: { business_id: string; name: string; auto: number; confirmed: number; corrected: number }[] = await this.dataSource.query(
      `SELECT e.business_id, b.name,
              COUNT(*) FILTER (WHERE e.action = 'auto_posted')::int AS auto,
              COUNT(*) FILTER (WHERE e.action = 'confirmed')::int AS confirmed,
              COUNT(*) FILTER (WHERE e.action IN ('corrected', 'undone'))::int AS corrected
         FROM autopilot_events e JOIN businesses b ON b.id = e.business_id
        WHERE e.created_at >= now() - INTERVAL '30 days'
        GROUP BY e.business_id, b.name
        ORDER BY auto DESC
        LIMIT 200`,
    );
    const tot = rows.reduce((a, r) => ({ auto: a.auto + r.auto, confirmed: a.confirmed + r.confirmed, corrected: a.corrected + r.corrected }), { auto: 0, confirmed: 0, corrected: 0 });
    const handled = tot.auto + tot.confirmed + tot.corrected - 0;
    const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);
    // Phase 40.7: businesses Autopilot moved to Suggest by itself (too many
    // corrections), as opposed to owners who picked Suggest.
    const dropped: { business_id: string; name: string; mode: string; paused_reason: string; paused_at: string | null }[] = await this.dataSource.query(
      `SELECT id AS business_id, name,
              settings->'autopilot'->>'mode' AS mode,
              settings->'autopilot'->>'paused_reason' AS paused_reason,
              settings->'autopilot'->>'paused_at' AS paused_at
         FROM businesses
        WHERE deleted_at IS NULL
          AND COALESCE(settings->'autopilot'->>'paused_reason', '') <> ''
        ORDER BY settings->'autopilot'->>'paused_at' DESC NULLS LAST
        LIMIT 200`,
    );
    return {
      dropped,
      targets: { automation_pct: 80, correction_pct: 3 },
      automation_pct: pct(tot.auto, handled),
      correction_pct: pct(tot.corrected, handled),
      totals: tot,
      businesses: rows.map((r) => {
        const h = r.auto + r.confirmed + r.corrected;
        return { business_id: r.business_id, name: r.name, auto_posted: r.auto, confirmed: r.confirmed, corrected: r.corrected, automation_pct: pct(r.auto, h), correction_pct: pct(r.corrected, h) };
      }),
    };
  }

  // ── Events ────────────────────────────────────────────────────────────────

  private async logEvent(
    businessId: string,
    rawId: string | null,
    merchantKey: string | null,
    action: AutopilotEventAction,
    o: { score?: number | null; sources?: string[] | null; detail?: Record<string, any> | null; journalEntryId?: string | null; userId?: string } = {},
  ) {
    await this.eventRepo
      .save(this.eventRepo.create({
        business_id: businessId,
        raw_transaction_id: rawId,
        merchant_key: merchantKey,
        action,
        score: o.score ?? null,
        sources: o.sources ?? null,
        detail: o.detail ?? null,
        journal_entry_id: o.journalEntryId ?? null,
        user_id: o.userId ?? AUTOPILOT_USER,
      }))
      .catch((err) => this.logger.warn(`Autopilot event write failed: ${(err as Error).message}`));
  }
}
