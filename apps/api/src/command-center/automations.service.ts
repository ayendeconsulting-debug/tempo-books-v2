import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AutomationRule } from './automation-rule.entity';
import { EmailTemplatesService } from './email-templates.service';
import { MailerService } from './mailer.service';

export interface CreateAutomationRuleDto {
  name: string;
  trigger_event: string;
  template_id: string;
  delay_minutes?: number;
}

export interface UpdateAutomationRuleDto {
  name?: string;
  trigger_event?: string;
  template_id?: string;
  delay_minutes?: number;
  is_active?: boolean;
}

@Injectable()
export class AutomationsService {
  private readonly logger = new Logger(AutomationsService.name);

  constructor(
    @InjectRepository(AutomationRule)
    private readonly ruleRepo: Repository<AutomationRule>,
    private readonly templatesService: EmailTemplatesService,
    private readonly mailer: MailerService,
  ) {}

  findAll(): Promise<AutomationRule[]> {
    return this.ruleRepo.find({ order: { created_at: 'DESC' } });
  }

  async create(dto: CreateAutomationRuleDto): Promise<AutomationRule> {
    await this.templatesService.findSendable(dto.template_id);
    const rule = this.ruleRepo.create({
      ...dto,
      is_active: true,
      delay_minutes: dto.delay_minutes ?? 0,
    });
    return this.ruleRepo.save(rule);
  }

  async update(id: string, dto: UpdateAutomationRuleDto): Promise<AutomationRule> {
    const rule = await this.ruleRepo.findOne({ where: { id } });
    if (!rule) throw new NotFoundException('Automation rule not found');
    if (dto.template_id && dto.template_id !== rule.template_id) {
      await this.templatesService.findSendable(dto.template_id);
    }
    Object.assign(rule, dto);
    return this.ruleRepo.save(rule);
  }

  async toggle(id: string): Promise<AutomationRule> {
    const rule = await this.ruleRepo.findOne({ where: { id } });
    if (!rule) throw new NotFoundException('Automation rule not found');
    rule.is_active = !rule.is_active;
    return this.ruleRepo.save(rule);
  }

  async remove(id: string): Promise<{ success: boolean }> {
    const rule = await this.ruleRepo.findOne({ where: { id } });
    if (!rule) throw new NotFoundException('Automation rule not found');
    await this.ruleRepo.remove(rule);
    return { success: true };
  }

  // ── Core: fire all active rules for a trigger event ───────────────────────
  async fireRules(
    triggerEvent: string,
    vars: Record<string, string>,
  ): Promise<void> {
    const rules = await this.ruleRepo.find({
      where: { trigger_event: triggerEvent, is_active: true },
    });
    if (rules.length === 0) return;

    const toEmail = vars.email;
    if (!toEmail) {
      this.logger.warn(`No email in vars for trigger ${triggerEvent} - skipping`);
      return;
    }

    for (const rule of rules) {
      let template;
      try {
        template = await this.templatesService.findSendable(rule.template_id);
      } catch (err) {
        this.logger.warn(`Rule "${rule.name}" skipped: ${(err as Error).message}`);
        continue;
      }
      await this.mailer.sendBlocks(template.name, toEmail, { ...template, blocks: template.blocks! }, vars, {
        trigger: `automation:${triggerEvent}`,
        unsubscribeCategory: template.category,
      });
    }
  }
}
