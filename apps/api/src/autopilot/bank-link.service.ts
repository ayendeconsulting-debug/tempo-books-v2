import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { PlaidAccount } from '../entities/plaid-account.entity';
import { Account, AccountSubtype, AccountType } from '../entities/account.entity';
import { RawTransaction, RawTransactionStatus } from '../entities/raw-transaction.entity';
import { chooseLedgerLink } from './bank-link';

export interface BankLinkView {
  id: string;
  name: string;
  mask: string | null;
  type: string | null;
  subtype: string | null;
  ledger_account_id: string | null;
  ledger_account_name: string | null;
}

/**
 * Phase 40.8 — the bank/card → ledger account link.
 */
@Injectable()
export class BankLinkService {
  private readonly logger = new Logger(BankLinkService.name);

  constructor(
    @InjectRepository(PlaidAccount)
    private readonly plaidAccountRepo: Repository<PlaidAccount>,
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
    @InjectRepository(RawTransaction)
    private readonly rawTxRepo: Repository<RawTransaction>,
  ) {}

  /** Link every Plaid account of the business that has no ledger account yet. */
  async ensureLinks(businessId: string): Promise<Map<string, string>> {
    const plaidAccounts = await this.plaidAccountRepo.find({ where: { business_id: businessId } });
    const map = new Map<string, string>();
    const unlinked = plaidAccounts.filter((p) => !p.ledger_account_id);

    if (unlinked.length > 0) {
      const accounts = await this.accountRepo.find({ where: { business_id: businessId } });
      const linked = new Set(plaidAccounts.map((p) => p.ledger_account_id).filter(Boolean) as string[]);

      for (const p of unlinked) {
        try {
          const plan = chooseLedgerLink(
            { name: p.name, official_name: p.official_name, type: p.type, subtype: p.subtype, mask: p.mask },
            accounts.map((a) => ({
              id: a.id, code: a.account_code, name: a.account_name, type: a.account_type,
              subtype: a.account_subtype, is_active: a.is_active,
            })),
            linked,
          );
          let ledgerId: string;
          if ('link' in plan) {
            ledgerId = plan.link;
          } else {
            const created = await this.accountRepo.save(this.accountRepo.create({
              business_id: businessId,
              account_code: plan.create.code,
              account_name: plan.create.name,
              account_type: plan.create.type as AccountType,
              account_subtype: plan.create.subtype as AccountSubtype,
              is_active: true,
            }));
            accounts.push(created);
            ledgerId = created.id;
            this.logger.log(`Created ledger account ${plan.create.code} "${plan.create.name}" for Plaid account ${p.id}`);
          }
          await this.plaidAccountRepo.update(p.id, { ledger_account_id: ledgerId });
          p.ledger_account_id = ledgerId;
          linked.add(ledgerId);
        } catch (err) {
          this.logger.warn(`Auto-link failed for Plaid account ${p.id}: ${(err as Error).message}`);
        }
      }
    }

    for (const p of plaidAccounts) if (p.ledger_account_id) map.set(p.account_id, p.ledger_account_id);
    return map;
  }

  /**
   * Ledger account for a raw transaction: its stored link, then the Plaid
   * account's link, then (for statement imports) an exact account-name match.
   */
  resolveSync(
    rawTx: Pick<RawTransaction, 'source_ledger_account_id' | 'plaid_account_id' | 'source_account_name'>,
    plaidLinks: Map<string, string>,
    accounts: Pick<Account, 'id' | 'account_name' | 'account_subtype' | 'is_active'>[],
  ): string | null {
    if (rawTx.source_ledger_account_id) return rawTx.source_ledger_account_id;
    if (rawTx.plaid_account_id && plaidLinks.has(rawTx.plaid_account_id)) return plaidLinks.get(rawTx.plaid_account_id)!;
    if (rawTx.source_account_name) {
      const byName = accounts.find(
        (a) => a.is_active && a.account_name === rawTx.source_account_name &&
          (a.account_subtype === AccountSubtype.BANK || a.account_subtype === AccountSubtype.CREDIT_CARD),
      );
      if (byName) return byName.id;
    }
    return null;
  }

  async resolve(businessId: string, rawTx: RawTransaction): Promise<string | null> {
    if (rawTx.source_ledger_account_id) return rawTx.source_ledger_account_id;
    const links = await this.ensureLinks(businessId);
    const accounts = await this.accountRepo.find({ where: { business_id: businessId } });
    return this.resolveSync(rawTx, links, accounts);
  }

  async list(businessId: string): Promise<BankLinkView[]> {
    await this.ensureLinks(businessId);
    const rows = await this.plaidAccountRepo.find({ where: { business_id: businessId }, order: { created_at: 'ASC' } });
    const ids = rows.map((r) => r.ledger_account_id).filter(Boolean) as string[];
    const accounts = ids.length ? await this.accountRepo.find({ where: { id: In(ids) } }) : [];
    const name = new Map(accounts.map((a) => [a.id, `${a.account_code} ${a.account_name}`]));
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      mask: r.mask,
      type: r.type,
      subtype: r.subtype,
      ledger_account_id: r.ledger_account_id,
      ledger_account_name: r.ledger_account_id ? name.get(r.ledger_account_id) ?? null : null,
    }));
  }

  /** Change the link. Lines still waiting move to the new account. */
  async setLink(businessId: string, plaidAccountId: string, ledgerAccountId: string): Promise<BankLinkView[]> {
    const plaid = await this.plaidAccountRepo.findOne({ where: { id: plaidAccountId, business_id: businessId } });
    if (!plaid) throw new NotFoundException('Bank account not found');
    const ledger = await this.accountRepo.findOne({ where: { id: ledgerAccountId, business_id: businessId } });
    if (!ledger) throw new NotFoundException('Ledger account not found');
    if (ledger.account_type !== AccountType.ASSET && ledger.account_type !== AccountType.LIABILITY) {
      throw new BadRequestException('Choose a bank, cash or credit card account');
    }
    await this.plaidAccountRepo.update(plaid.id, { ledger_account_id: ledger.id });
    await this.rawTxRepo.update(
      { business_id: businessId, plaid_account_id: plaid.account_id, status: In([RawTransactionStatus.PENDING]) },
      { source_ledger_account_id: ledger.id },
    );
    await this.rawTxRepo.update(
      { business_id: businessId, plaid_account_id: plaid.account_id, source_ledger_account_id: IsNull() },
      { source_ledger_account_id: ledger.id },
    );
    return this.list(businessId);
  }
}
