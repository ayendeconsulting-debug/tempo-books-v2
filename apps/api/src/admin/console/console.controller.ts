import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import { AdminGuard } from '../admin.guard';
import { AdminConsoleService } from './console.service';
import { TeamService } from '../../team/team.service';

/**
 * Phase 40.7 — read endpoints behind the standalone admin console, plus
 * "resend invite". Read-only views only: no impersonation, no signing in
 * as a customer.
 */
@Controller('admin/console')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminConsoleController {
  constructor(
    private readonly console: AdminConsoleService,
    private readonly team: TeamService,
  ) {}

  @Get('businesses')
  businesses(@Query() q: Record<string, string>) {
    return this.console.listBusinesses({ q: q.q, plan: q.plan, status: q.status, page: q.page, pageSize: q.pageSize });
  }

  @Get('businesses/:id')
  business(@Param('id', ParseUUIDPipe) id: string) {
    return this.console.getBusiness(id);
  }

  /** Resend a pending "invite your accountant" email for a business. */
  @Post('businesses/:id/team/:memberId/resend')
  @HttpCode(HttpStatus.OK)
  resendInvite(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Req() req: Request,
  ) {
    return this.team.adminResend(id, memberId, req.user!.userId);
  }

  @Get('users')
  users(@Query() q: Record<string, string>) {
    return this.console.listUsers({ q: q.q, page: q.page, pageSize: q.pageSize });
  }

  @Get('users/:id')
  user(@Param('id') id: string) {
    return this.console.getUser(id);
  }

  @Get('subscriptions')
  subscriptions(@Query() q: Record<string, string>) {
    return this.console.listSubscriptions({ status: q.status, plan: q.plan, q: q.q, page: q.page, pageSize: q.pageSize });
  }

  @Get('system')
  system() {
    return this.console.system();
  }

  @Get('audit-log')
  auditLog(@Query() q: Record<string, string>) {
    return this.console.auditLog({ q: q.q, page: q.page, pageSize: q.pageSize });
  }
}
