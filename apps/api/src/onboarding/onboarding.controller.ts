import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { IsBoolean } from 'class-validator';
import { Request } from 'express';
import { Roles } from '../auth/roles.decorator';
import { OnboardingService } from './onboarding.service';

export class ToggleDto {
  @IsBoolean() on: boolean;
}

/**
 * Phase 40.10 — getting started checklist, page tips and sample data mode.
 * GET /onboarding is cheap (one query) and safe to call on every Home load.
 */
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get()
  progress(@Req() req: Request) {
    return this.onboarding.progress(req.user!.businessId);
  }

  /** Opening a "visit" step's screen (chart of accounts, tax estimate). */
  @Post('visit/:step')
  @HttpCode(HttpStatus.OK)
  visit(@Req() req: Request, @Param('step') step: string) {
    return this.onboarding.markVisit(req.user!.businessId, step);
  }

  @Roles('admin')
  @Post('hidden')
  @HttpCode(HttpStatus.OK)
  hidden(@Req() req: Request, @Body() dto: ToggleDto) {
    return this.onboarding.setHidden(req.user!.businessId, dto.on);
  }

  @Roles('admin')
  @Post('finish')
  @HttpCode(HttpStatus.OK)
  finish(@Req() req: Request) {
    return this.onboarding.finish(req.user!.businessId);
  }

  @Roles('admin')
  @Post('sample')
  @HttpCode(HttpStatus.OK)
  sample(@Req() req: Request, @Body() dto: ToggleDto) {
    return this.onboarding.setSample(req.user!.businessId, dto.on);
  }

  /** The example business, or null when sample mode is off (then show real numbers). */
  @Get('sample')
  sampleData(@Req() req: Request) {
    return this.onboarding.sampleData(req.user!.businessId);
  }

  /* ── Page tips (per person) ─────────────────────────────────────── */

  @Get('tips')
  tips(@Req() req: Request) {
    return this.onboarding.dismissedTips(req.user!.userId);
  }

  @Post('tips/reset')
  @HttpCode(HttpStatus.OK)
  resetTips(@Req() req: Request) {
    return this.onboarding.resetTips(req.user!.userId);
  }

  @Post('tips/:page/dismiss')
  @HttpCode(HttpStatus.OK)
  dismissTip(@Req() req: Request, @Param('page') page: string) {
    return this.onboarding.dismissTip(req.user!.userId, page);
  }
}
