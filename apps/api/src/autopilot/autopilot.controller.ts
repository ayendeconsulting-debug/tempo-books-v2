import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import { Roles } from '../auth/roles.decorator';
import { AdminGuard } from '../admin/admin.guard';
import { AutopilotService } from './autopilot.service';
import { AutopilotRulesService } from './autopilot-rules.service';
import { BankLinkService } from './bank-link.service';
import {
  ApplySimilarDto, BulkConfirmDto, ConfirmDto, LedgerLinkDto, RuleDto, RuleFromMerchantDto, SettingsDto, UpdateRuleDto,
} from './dto/autopilot.dto';
import type { Choice } from './scoring';

/**
 * Phase 40.8 — Autopilot.
 * Reads are open to every role; anything that changes the books needs
 * owner or accountant (org:admin).
 */
@Controller('autopilot')
export class AutopilotController {
  constructor(
    private readonly autopilot: AutopilotService,
    private readonly rules: AutopilotRulesService,
    private readonly bankLinks: BankLinkService,
  ) {}

  @Get('review')
  review(@Req() req: Request) {
    return this.autopilot.review(req.user!.businessId);
  }

  @Get('stats')
  stats(@Req() req: Request) {
    return this.autopilot.stats(req.user!.businessId);
  }

  @Get('summary')
  summary(@Req() req: Request) {
    return this.autopilot.summary(req.user!.businessId);
  }

  @Get('settings')
  settings(@Req() req: Request) {
    return this.autopilot.getSettings(req.user!.businessId);
  }

  @Roles('admin')
  @Patch('settings')
  updateSettings(@Req() req: Request, @Body() dto: SettingsDto) {
    return this.autopilot.updateSettings(req.user!.businessId, dto.mode, req.user!.userId);
  }

  @Roles('admin')
  @Post('run')
  run(@Req() req: Request) {
    return this.autopilot.run(req.user!.businessId, { force: true });
  }

  @Roles('admin')
  @Post('bulk-confirm')
  async bulkConfirm(@Req() req: Request, @Body() dto: BulkConfirmDto) {
    let done = 0;
    const errors: string[] = [];
    for (const id of dto.ids.slice(0, 500)) {
      try {
        await this.autopilot.confirm(req.user!.businessId, id, req.user!.userId);
        done++;
      } catch (err) {
        errors.push((err as Error).message);
      }
    }
    return { done, failed: errors.length, errors: [...new Set(errors)].slice(0, 5) };
  }

  @Get('rules')
  listRules(@Req() req: Request) {
    return this.rules.list(req.user!.businessId);
  }

  @Roles('admin')
  @Post('rules')
  createRule(@Req() req: Request, @Body() dto: RuleDto) {
    return this.rules.create(req.user!.businessId, req.user!.userId, dto as any);
  }

  @Roles('admin')
  @Post('rules/from-merchant')
  async ruleFromMerchant(@Req() req: Request, @Body() dto: RuleFromMerchantDto) {
    const rule = await this.autopilot.createRuleFromChoice(
      req.user!.businessId, dto.merchant_key.toLowerCase().trim(), dto.merchant ?? dto.merchant_key, dto.choice as Choice, 'manual', req.user!.userId,
    );
    if (rule) await this.autopilot.run(req.user!.businessId, { force: true });
    return rule;
  }

  @Roles('admin')
  @Patch('rules/:id')
  updateRule(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRuleDto) {
    return this.rules.update(req.user!.businessId, id, dto as any);
  }

  @Roles('admin')
  @Delete('rules/:id')
  removeRule(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.rules.remove(req.user!.businessId, id);
  }

  @Get('bank-links')
  bankLinksList(@Req() req: Request) {
    return this.bankLinks.list(req.user!.businessId);
  }

  @Roles('admin')
  @Patch('bank-links/:id')
  setBankLink(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LedgerLinkDto) {
    return this.bankLinks.setLink(req.user!.businessId, id, dto.ledger_account_id);
  }

  @Get(':id/similar')
  similar(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.autopilot.similar(req.user!.businessId, id);
  }

  @Roles('admin')
  @Post(':id/confirm')
  confirm(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmDto) {
    return this.autopilot.confirm(req.user!.businessId, id, req.user!.userId, (dto.choice as Choice) ?? null);
  }

  @Roles('admin')
  @Post(':id/apply-similar')
  applySimilar(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ApplySimilarDto) {
    return this.autopilot.applyToSimilar(req.user!.businessId, id, req.user!.userId, dto.choice as Choice, dto.ids);
  }

  @Roles('admin')
  @Post(':id/undo')
  undo(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.autopilot.undo(req.user!.businessId, id, req.user!.userId);
  }
}

/** Platform admin metrics: automation rate (target 80%+) and correction rate (target under 3%). */
@Controller('admin/autopilot')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AutopilotAdminController {
  constructor(private readonly autopilot: AutopilotService) {}

  @Get('metrics')
  metrics() {
    return this.autopilot.adminMetrics();
  }
}
