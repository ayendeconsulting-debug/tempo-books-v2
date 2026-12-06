import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { AdminGuard } from '../admin/admin.guard';
import { Public } from '../auth/public.decorator';
import { IntegrationsService } from './integrations.service';
import { LeadSourcesService, type InboundLead } from './lead-sources.service';
import { safeEqual } from './secret-box';
import { UnauthorizedException } from '@nestjs/common';

/** Phase 40.9 C — Integrations page API. Secret values go in, never come out. */
@Controller('admin/integrations')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService, private readonly sources: LeadSourcesService) {}

  private actor(req: any): string | undefined {
    return req.user?.userId ?? req.user?.sub;
  }

  @Get()
  list() {
    return this.integrations.list();
  }

  @Put(':key')
  async set(@Param('key') key: string, @Body() body: { value: string | boolean | number | null }, @Req() req: any) {
    await this.integrations.set(key, body?.value ?? null, this.actor(req));
    return this.sources.test(key);
  }

  @Delete(':key')
  async clear(@Param('key') key: string, @Req() req: any) {
    await this.integrations.set(key, null, this.actor(req));
    return { success: true };
  }

  /** New inbound webhook secret, shown once. */
  @Post(':key/generate')
  @HttpCode(HttpStatus.OK)
  generate(@Param('key') key: string, @Req() req: any) {
    return this.integrations.generate(key, this.actor(req));
  }

  @Post(':key/test')
  @HttpCode(HttpStatus.OK)
  test(@Param('key') key: string) {
    return this.sources.test(key);
  }

  @Post('hubspot/sync')
  @HttpCode(HttpStatus.OK)
  syncHubSpot() {
    return this.sources.syncHubSpot();
  }

  /** Small CASL-limited cold import from Apollo (25 max). */
  @Post('apollo/import')
  @HttpCode(HttpStatus.OK)
  apolloImport(@Body() body: { titles?: string[]; locations?: string[]; sizes?: string[]; limit?: number }) {
    return this.sources.apolloImport(body ?? {});
  }

  /** Leads, conversions and revenue by source. */
  @Get('sources')
  leadSources() {
    return this.sources.sources();
  }
}

/** Inbound lead webhook: any form tool or Zapier can post here with the shared secret. */
@Controller('public/leads')
export class InboundLeadsController {
  constructor(private readonly integrations: IntegrationsService, private readonly sources: LeadSourcesService) {}

  @Public()
  @Post('inbound')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  async inbound(@Req() req: any, @Body() body: InboundLead) {
    const secret = await this.integrations.get('inbound_webhook_secret');
    const given = String(req.headers['x-tempo-secret'] ?? '').trim() || String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!secret || !given || !safeEqual(given, secret)) throw new UnauthorizedException('Invalid or missing webhook secret');
    return this.sources.inbound(body ?? {});
  }
}
