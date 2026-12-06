import {
  Controller,
  Post,
  Delete,
  Get,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from './admin.guard';
import { AdminService, SeedScenario } from './admin.service';
import { BusinessMode } from '../entities/business.entity';
import { SubscriptionPlan } from '../entities/subscription.entity';
import { BillingService } from '../billing/billing.service';
import { SetCompDto } from '../billing/dto/billing.dto';

@Controller('admin')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly billingService: BillingService,
  ) {}

  /**
   * POST /admin/businesses/:id/comp — turn a complimentary / ambassador
   * plan on or off. Comp businesses get the plan with no Stripe charge.
   */
  @Post('businesses/:id/comp')
  @HttpCode(HttpStatus.OK)
  setComp(@Param('id') id: string, @Body() dto: SetCompDto) {
    return this.billingService.setComp(id, { plan: dto.plan, enabled: dto.enabled, note: dto.note });
  }

  /** GET /admin/check — verify admin access */
  @Get('check')
  check() {
    return this.adminService.checkAdmin();
  }

  /** GET /admin/accounts — list all test accounts */
  @Get('accounts')
  listAccounts() {
    return this.adminService.listAccounts();
  }

  /** DELETE /admin/accounts/:id — hard delete a test account and all its data */
  @Delete('accounts/:id')
  @HttpCode(HttpStatus.OK)
  deleteAccount(@Param('id') id: string) {
    return this.adminService.deleteAccount(id);
  }

  /** POST /admin/seed-account */
  @Post('seed-account')
  @HttpCode(HttpStatus.CREATED)
  seedAccount(
    @Body()
    body: {
      businessName: string;
      clerkOrgId: string;
      mode: BusinessMode;
      plan: SubscriptionPlan;
      trialEndsAt: string;
    },
  ) {
    return this.adminService.seedAccount(body);
  }

  /** POST /admin/seed-transactions */
  @Post('seed-transactions')
  @HttpCode(HttpStatus.CREATED)
  seedTransactions(
    @Body() body: { businessId: string; scenario: SeedScenario },
  ) {
    return this.adminService.seedTransactions(body.businessId, body.scenario);
  }

  /** DELETE /admin/clear-transactions */
  @Delete('clear-transactions')
  @HttpCode(HttpStatus.OK)
  clearTransactions(@Query('businessId') businessId: string) {
    return this.adminService.clearTransactions(businessId);
  }

  /** POST /admin/provision-demo/starter */
  @Post('provision-demo/starter')
  @HttpCode(HttpStatus.CREATED)
  provisionDemoStarter(@Body() body: { orgId: string; businessName: string; trialEndsAt?: string }) {
    return this.adminService.provisionDemoStarter(body);
  }

  /** POST /admin/provision-demo/pro */
  @Post('provision-demo/pro')
  @HttpCode(HttpStatus.CREATED)
  provisionDemoPro(@Body() body: { orgId: string; businessName: string; trialEndsAt?: string }) {
    return this.adminService.provisionDemoPro(body);
  }

  /** POST /admin/provision-demo/business */
  @Post('provision-demo/business')
  @HttpCode(HttpStatus.CREATED)
  provisionDemoBusiness(@Body() body: { orgId: string; businessName: string; trialEndsAt?: string }) {
    return this.adminService.provisionDemoBusiness(body);
  }

  /** POST /admin/provision-demo-suite */
  @Post('provision-demo-suite')
  @HttpCode(HttpStatus.CREATED)
  provisionDemoSuite(
    @Body()
    body: {
      starterOrgId: string;
      starterBusinessName: string;
      proOrgId: string;
      proBusinessName: string;
      businessOrgId: string;
      businessBusinessName: string;
      trialEndsAt?: string;
    },
  ) {
    return this.adminService.provisionDemoSuite(body);
  }

  /** POST /admin/backfill-cca-accounts -- one-time backfill of CCA + Fixed Assets accounts */
  @Post('backfill-cca-accounts')
  @HttpCode(HttpStatus.OK)
  backfillCcaAccounts() {
    return this.adminService.backfillCcaAccounts();
  }

  /** POST /admin/seed-vendor-library -- Phase 34: seed CA vendor patterns (idempotent upsert) */
  @Post('seed-vendor-library')
  @HttpCode(HttpStatus.OK)
  seedVendorLibrary() {
    return this.adminService.seedVendorLibrary();
  }

  /** POST /admin/seed-mcc-map -- Phase 34: seed MCC -> category map (idempotent upsert) */
  @Post('seed-mcc-map')
  @HttpCode(HttpStatus.OK)
  seedMccMap() {
    return this.adminService.seedMccMap();
  }

  /** POST /admin/seed-all -- Phase 34: run all Smart Match seeders in one call (single auth) */
  @Post('seed-all')
  @HttpCode(HttpStatus.OK)
  seedAll() {
    return this.adminService.seedAll();
  }
}
