import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AutopilotRule } from '../entities/autopilot-rule.entity';
import { Account } from '../entities/account.entity';
import { BudgetCategory } from '../entities/budget-category.entity';
import { TaxCode } from '../entities/tax-code.entity';
import { RuleActions, RuleConditions, describeRule, validateRule } from './rules-engine';

export interface RuleInput {
  name?: string;
  conditions: RuleConditions;
  actions: RuleActions;
  priority?: number;
  is_active?: boolean;
}

/** Phase 40.8 — Sorting rules (create, change, remove). */
@Injectable()
export class AutopilotRulesService {
  constructor(
    @InjectRepository(AutopilotRule) private readonly ruleRepo: Repository<AutopilotRule>,
    @InjectRepository(Account) private readonly accountRepo: Repository<Account>,
    @InjectRepository(BudgetCategory) private readonly categoryRepo: Repository<BudgetCategory>,
    @InjectRepository(TaxCode) private readonly taxRepo: Repository<TaxCode>,
  ) {}

  async list(businessId: string) {
    const rules = await this.ruleRepo.find({ where: { business_id: businessId }, order: { priority: 'ASC', created_at: 'ASC' } });
    const accounts = await this.accountRepo.find({ where: { business_id: businessId } });
    const categories = await this.categoryRepo.find({ where: { business_id: businessId } });
    const acct = (id?: string | null) => {
      const a = accounts.find((x) => x.id === id);
      return a ? `${a.account_code} ${a.account_name}` : 'an account';
    };
    const then = (a: RuleActions): string => {
      if (a.ignore) return 'Ignore';
      if (a.transfer_account_id) return `Transfer to ${acct(a.transfer_account_id)}`;
      if (a.split?.length) return `Split: ${a.split.map((l) => `${l.pct}% ${acct(l.account_id)}`).join(', ')}`;
      if (a.business_pct) return `${a.business_pct}% ${acct(a.account_id)}, rest personal`;
      if (a.is_personal || a.personal_category_id) {
        const c = categories.find((x) => x.id === a.personal_category_id);
        return `Personal${c ? ` · ${c.name}` : ''}`;
      }
      return acct(a.account_id);
    };
    return rules.map((r) => ({
      ...r,
      when_text: describeRule(r.conditions, (id) => acct(id)),
      then_text: then(r.actions ?? {}),
    }));
  }

  private async assertRefs(businessId: string, input: RuleInput) {
    const msg = validateRule(input.conditions ?? {}, input.actions ?? {});
    if (msg) throw new BadRequestException(msg);
    const a = input.actions;
    const ids = [a.account_id, a.transfer_account_id, input.conditions.account_id, ...(a.split ?? []).map((l) => l.account_id)].filter(Boolean) as string[];
    if (ids.length) {
      const found = await this.accountRepo.count({ where: { business_id: businessId, id: In([...new Set(ids)]) } });
      if (found !== new Set(ids).size) throw new BadRequestException('One of the accounts is not in this business');
    }
    if (a.personal_category_id) {
      const ok = await this.categoryRepo.count({ where: { business_id: businessId, id: a.personal_category_id } });
      if (!ok) throw new BadRequestException('Spending category not found');
    }
    if (a.tax_code_id) {
      const ok = await this.taxRepo.count({ where: { business_id: businessId, id: a.tax_code_id } });
      if (!ok) throw new BadRequestException('Tax code not found');
    }
  }

  private clean(input: RuleInput): { conditions: RuleConditions; actions: RuleActions } {
    const strip = <T extends object>(o: T): T =>
      Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '')) as T;
    const conditions = strip(input.conditions);
    if (conditions.merchant) conditions.merchant = String(conditions.merchant).toLowerCase().trim();
    return { conditions, actions: strip(input.actions) };
  }

  async create(businessId: string, userId: string, input: RuleInput) {
    await this.assertRefs(businessId, input);
    const { conditions, actions } = this.clean(input);
    const name = (input.name ?? '').trim() || describeRule(conditions, () => 'account').slice(0, 160) || 'Rule';
    return this.ruleRepo.save(this.ruleRepo.create({
      business_id: businessId, name: name.slice(0, 160), conditions, actions,
      priority: input.priority ?? 100, is_active: input.is_active ?? true, source: 'manual', created_by: userId,
    }));
  }

  async update(businessId: string, id: string, input: Partial<RuleInput>) {
    const rule = await this.ruleRepo.findOne({ where: { id, business_id: businessId } });
    if (!rule) throw new NotFoundException('Rule not found');
    const merged: RuleInput = {
      name: input.name ?? rule.name,
      conditions: input.conditions ?? rule.conditions,
      actions: input.actions ?? rule.actions,
      priority: input.priority ?? rule.priority,
      is_active: input.is_active ?? rule.is_active,
    };
    await this.assertRefs(businessId, merged);
    const { conditions, actions } = this.clean(merged);
    Object.assign(rule, { name: (merged.name ?? '').slice(0, 160) || rule.name, conditions, actions, priority: merged.priority, is_active: merged.is_active });
    // A rule someone edits is theirs now.
    if (rule.source === 'auto') rule.source = 'manual';
    return this.ruleRepo.save(rule);
  }

  async remove(businessId: string, id: string) {
    const res = await this.ruleRepo.delete({ id, business_id: businessId });
    if (!res.affected) throw new NotFoundException('Rule not found');
    return { ok: true };
  }
}
