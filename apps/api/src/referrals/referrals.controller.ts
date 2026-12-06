import {
  Controller, Get, Post, Patch, Put, Param, Body, Query, Req, Res,
  UseGuards, HttpCode, HttpStatus, ForbiddenException, BadRequestException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { AdminGuard } from '../admin/admin.guard';
import { Public } from '../auth/public.decorator';
import { ReferralsService } from './referrals.service';
import { CustomerReferralsService } from './customer-referrals.service';
import { PartnerProgramService } from './partner-program.service';
import { ProgramSettingsService } from './program-settings.service';
import type { PartnerApplication, ProgramSettings } from './referral-rules';
import { verifyPartnerToken } from './partner-dashboard.helper';

@Controller('referrals')
export class ReferralsController {
  constructor(private readonly referralsService: ReferralsService, private readonly customers: CustomerReferralsService) {}

  // ── Public: Click Tracking ────────────────────────────────────────────

  @Public()
  @Post('track-click')
  @HttpCode(HttpStatus.OK)
  trackClick(@Body() body: { referral_code: string; metadata?: Record<string, any> }) {
    return this.referralsService.trackClick(body.referral_code, body.metadata);
  }

  // ── Authenticated: Signup Attribution ─────────────────────────────────

  @Post('attribute')
  @HttpCode(HttpStatus.OK)
  attributeSignup(@Req() req: Request, @Body() body: { referral_code: string }) {
    return this.referralsService.attributeSignup(req.user!.userId, body.referral_code, req.user!.businessId || undefined);
  }

  // ── Authenticated: the business's own share link (Settings) ──────────

  @Get('me')
  mine(@Req() req: Request) {
    return this.customers.mine(req.user!.businessId);
  }

  // ── Public: Partner Dashboard ───────────────────────────────────────

  @Public()
  @Get('partner-dashboard')
  async getPartnerDashboard(@Query('token') token: string) {
    if (!token) throw new ForbiddenException('Token required');
    const email = verifyPartnerToken(token);
    if (!email) throw new ForbiddenException('Invalid or expired token');
    return this.referralsService.getPartnerDashboardData(email);
  }

  // ── Admin: Partner CRUD ───────────────────────────────────────────────

  @Get('partners')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  listPartners() { return this.referralsService.listPartners(); }

  @Post('partners')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @HttpCode(HttpStatus.CREATED)
  createPartner(@Body() dto: {
    name: string; type: 'bank' | 'accountant' | 'user' | 'community';
    email: string; referral_code?: string;
    commission_type?: 'percentage' | 'flat'; commission_value?: number; notes?: string;
    payout_method?: 'stripe' | 'etransfer' | null; payout_email?: string | null;
  }, @Req() req: Request) { return this.referralsService.createPartner(dto, req.user?.userId); }

  @Get('partners/:id')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  getPartner(@Param('id') id: string) { return this.referralsService.getPartner(id); }

  @Patch('partners/:id')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  updatePartner(@Param('id') id: string, @Body() dto: {
    commission_type?: 'percentage' | 'flat'; commission_value?: number;
    is_active?: boolean; notes?: string; email?: string;
    payout_method?: 'stripe' | 'etransfer' | null; payout_email?: string | null;
  }) { return this.referralsService.updatePartner(id, dto); }

  @Post('partners/:id/generate-link')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @HttpCode(HttpStatus.OK)
  generateDashboardLink(@Param('id') id: string) {
    return this.referralsService.generateDashboardLink(id);
  }

  @Post('partners/:id/send-link')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @HttpCode(HttpStatus.OK)
  sendDashboardLink(@Param('id') id: string) {
    return this.referralsService.sendDashboardLink(id);
  }

  // ── Admin: Referral Events ────────────────────────────────────────────

  @Get('events')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  listEvents(@Query('partnerId') partnerId?: string, @Query('eventType') eventType?: string) {
    return this.referralsService.listEvents(partnerId, eventType);
  }

  // ── Admin: Commission Management ──────────────────────────────────────

  @Get('commissions')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  listCommissions(@Query('partnerId') partnerId?: string) {
    return this.referralsService.listCommissions(partnerId);
  }

  @Post('commissions/bulk-update')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @HttpCode(HttpStatus.OK)
  bulkUpdateCommissions(@Body() body: { ids: string[]; status: 'paid' | 'voided'; paid_at?: string }) {
    return this.referralsService.bulkUpdateCommissions(body.ids, body.status, body.paid_at);
  }
}

/** Phase 40.9 D — public apply-to-partner form. */
@Controller('public/partners')
export class PartnerApplyController {
  constructor(private readonly program: PartnerProgramService) {}

  @Public()
  @Post('apply')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  apply(@Body() body: PartnerApplication) {
    return this.program.apply(body ?? ({} as PartnerApplication));
  }
}

/** Phase 40.9 D — admin: applications, fraud review, customer referrals, payout batches, program settings. */
@Controller('admin/referrals')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminReferralsController {
  constructor(
    private readonly program: PartnerProgramService,
    private readonly settings: ProgramSettingsService,
    private readonly customers: CustomerReferralsService,
    private readonly referrals: ReferralsService,
  ) {}

  private actor(req: any): string {
    return req.user?.userId ?? 'admin';
  }

  @Get('program')
  getProgram() { return this.settings.get(); }

  @Put('program')
  setProgram(@Body() body: Partial<ProgramSettings>) { return this.settings.set(body ?? {}); }

  @Post('partners/:id/approve')
  @HttpCode(HttpStatus.OK)
  approve(@Param('id') id: string, @Req() req: any) { return this.program.approve(id, this.actor(req)); }

  @Post('partners/:id/reject')
  @HttpCode(HttpStatus.OK)
  reject(@Param('id') id: string, @Body() body: { reason?: string }, @Req() req: any) { return this.program.reject(id, this.actor(req), body?.reason); }

  @Post('partners/:id/hold')
  @HttpCode(HttpStatus.OK)
  hold(@Param('id') id: string, @Body() body: { reason?: string }, @Req() req: any) { return this.program.holdForReview(id, this.actor(req), body?.reason); }

  @Post('partners/:id/clear-review')
  @HttpCode(HttpStatus.OK)
  clearReview(@Param('id') id: string, @Req() req: any) { return this.program.clearReview(id, this.actor(req)); }

  /** Pay a line in the next batch without waiting out the 30 days (goodwill or testing). */
  @Post('commissions/:id/release')
  @HttpCode(HttpStatus.OK)
  async release(@Param('id') id: string) {
    const r = await this.referrals.releaseHold(id);
    if (!r) throw new BadRequestException('Only commission on hold (not yet in a batch) can be released.');
    return { success: true };
  }

  @Get('customer-referrals')
  customerReferrals(@Query('status') status?: string) { return this.customers.adminList(status || undefined); }

  @Post('customer-referrals/:id/void')
  @HttpCode(HttpStatus.OK)
  voidReferral(@Param('id') id: string, @Body() body: { reason?: string }) { return this.customers.adminVoid(id, body?.reason ?? ''); }

  /** Give the referrer their credit now instead of waiting out the hold. */
  @Post('customer-referrals/:id/credit-now')
  @HttpCode(HttpStatus.OK)
  creditNow(@Param('id') id: string) { return this.customers.creditNow(id); }

  @Get('payouts')
  payouts() { return this.program.listBatches(); }

  @Post('payouts/build')
  @HttpCode(HttpStatus.OK)
  build(@Req() req: any) { return this.program.buildBatch(this.actor(req)); }

  @Get('payouts/:id')
  payout(@Param('id') id: string) { return this.program.batch(id); }

  @Get('payouts/:id/csv')
  async csv(@Param('id') id: string, @Res() res: Response) {
    const { filename, csv } = await this.program.batchCsv(id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Post('payouts/:id/approve')
  @HttpCode(HttpStatus.OK)
  approveBatch(@Param('id') id: string, @Req() req: any) { return this.program.approveBatch(id, this.actor(req)); }

  @Post('payouts/:id/mark-paid')
  @HttpCode(HttpStatus.OK)
  markPaid(@Param('id') id: string, @Body() body: { note?: string }, @Req() req: any) { return this.program.markPaid(id, this.actor(req), body?.note); }

  @Post('payouts/:id/cancel')
  @HttpCode(HttpStatus.OK)
  cancelBatch(@Param('id') id: string) { return this.program.cancelBatch(id); }
}
