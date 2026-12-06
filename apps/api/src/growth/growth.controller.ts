import { BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../admin/admin.guard';
import { ClerkAdminLookup } from '../admin/console/clerk-admin';
import { GROWTH_EVENTS, GrowthBus, type GrowthEventType } from './growth-bus';
import { GrowthAdminService } from './growth-admin.service';
import type { GrowthSettings } from './growth-settings.entity';
import { JourneysService, type JourneyInput } from './journeys.service';

/** Phase 40.9 B — Growth admin API: settings, journeys, contacts, results. */
@Controller('admin/growth')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class GrowthController {
  constructor(
    private readonly admin: GrowthAdminService,
    private readonly journeys: JourneysService,
    private readonly bus: GrowthBus,
    private readonly clerk: ClerkAdminLookup,
  ) {}

  private actor(req: any): string | undefined {
    return req.user?.userId ?? req.user?.sub;
  }

  /* Settings and safety */

  @Get('overview')
  overview() {
    return this.admin.overview();
  }

  @Get('settings')
  settings() {
    return this.admin.settings();
  }

  @Patch('settings')
  updateSettings(@Body() body: Partial<GrowthSettings>, @Req() req: any) {
    return this.admin.updateSettings(body ?? {}, this.actor(req));
  }

  /** Pause-all switch: stops every marketing send (journeys hold, campaigns wait). Transactional email is never paused. */
  @Post('pause')
  @HttpCode(HttpStatus.OK)
  pause(@Body() body: { paused: boolean }, @Req() req: any) {
    return this.admin.updateSettings({ paused: !!body?.paused }, this.actor(req));
  }

  @Get('catalog')
  catalog() {
    return this.admin.catalog();
  }

  @Get('contacts')
  contacts(@Query('q') q?: string, @Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.admin.contactsList(q, Number(limit) || 50, Number(offset) || 0);
  }

  /** AI drafts copy; the template is saved needing approval. */
  @Post('ai-draft')
  aiDraft(@Body() body: { brief: string; category?: 'tips' | 'broadcasts' | 'partnership' | 'cold'; name?: string }) {
    return this.admin.aiDraft(body ?? ({} as any));
  }

  /** Fire an event for the signed-in admin's own address (e.g. payment.succeeded to test a goal exit). */
  @Post('test-event')
  @HttpCode(HttpStatus.OK)
  async testEvent(@Body() body: { type: string; vars?: Record<string, unknown> }, @Req() req: any) {
    if (!body?.type || !(body.type in GROWTH_EVENTS)) throw new BadRequestException('Unknown event.');
    const u = await this.clerk.getUser(this.actor(req) ?? '');
    if (!u?.email) throw new BadRequestException('Could not find your email address.');
    this.bus.emit(body.type as GrowthEventType, { ...(body.vars ?? {}), email: u.email, test: true });
    return { queued: body.type, to: u.email };
  }

  /* Journeys */

  @Get('journeys')
  async listJourneys() {
    const [journeys, stats] = await Promise.all([this.journeys.list(), this.journeys.stats()]);
    return { journeys, stats };
  }

  @Get('journeys/:id')
  async getJourney(@Param('id') id: string) {
    const [journey, sends] = await Promise.all([this.journeys.get(id), this.journeys.sendStats('journey_id', id)]);
    return { journey, sends };
  }

  @Get('journeys/:id/enrollments')
  enrollments(@Param('id') id: string, @Query('status') status?: string) {
    return this.journeys.enrollments(id, status);
  }

  @Post('journeys')
  create(@Body() body: JourneyInput) {
    return this.journeys.create(body);
  }

  @Patch('journeys/:id')
  update(@Param('id') id: string, @Body() body: Partial<JourneyInput>) {
    return this.journeys.update(id, body);
  }

  @Post('journeys/:id/activate')
  @HttpCode(HttpStatus.OK)
  activate(@Param('id') id: string, @Req() req: any) {
    return this.journeys.setActive(id, true, this.actor(req));
  }

  @Post('journeys/:id/deactivate')
  @HttpCode(HttpStatus.OK)
  deactivate(@Param('id') id: string, @Req() req: any) {
    return this.journeys.setActive(id, false, this.actor(req));
  }

  /** Run the journey on your own address, skipping consent and timing (waits follow wait scale). */
  @Post('journeys/:id/test')
  @HttpCode(HttpStatus.OK)
  test(@Param('id') id: string, @Body() body: { vars?: Record<string, any> }, @Req() req: any) {
    return this.admin.testEnroll(id, this.actor(req), body?.vars ?? {});
  }

  @Delete('journeys/:id')
  async remove(@Param('id') id: string) {
    await this.journeys.remove(id);
    return { success: true };
  }
}
