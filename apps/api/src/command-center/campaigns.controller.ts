import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
  Request,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../admin/admin.guard';
import { CampaignsService, CreateCampaignDto } from './campaigns.service';
import { SegmentationService } from './segmentation.service';

// -- Campaigns ---------------------------------------------------------------
@Controller('admin/campaigns')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class CampaignsController {
  constructor(private readonly service: CampaignsService) {}

  /** GET /admin/campaigns */
  @Get()
  findAll() {
    return this.service.findAll();
  }

  /** POST /admin/campaigns */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateCampaignDto, @Request() req: any) {
    return this.service.create({
      ...dto,
      created_by: req.user?.sub ?? req.user?.userId ?? undefined,
    });
  }

  /** GET /admin/campaigns/:id/recipients -- must be before :id/send|cancel */
  @Get(':id/recipients')
  getRecipients(@Param('id') id: string) {
    return this.service.getRecipients(id);
  }

  /** GET /admin/campaigns/:id/results -- opens, clicks, conversions per subject variant */
  @Get(':id/results')
  results(@Param('id') id: string) {
    return this.service.results(id);
  }

  /** GET /admin/campaigns/:id/preflight -- audience size now and whether a typed confirmation is needed */
  @Get(':id/preflight')
  preflight(@Param('id') id: string) {
    return this.service.preflight(id);
  }

  /** POST /admin/campaigns/:id/send  { confirm?: recipient count, typed } */
  @Post(':id/send')
  @HttpCode(HttpStatus.OK)
  send(@Param('id') id: string, @Body() body: { confirm?: string | number } = {}) {
    return this.service.send(id, body?.confirm);
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  pause(@Param('id') id: string) {
    return this.service.pause(id);
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  resume(@Param('id') id: string) {
    return this.service.resume(id);
  }

  /** POST /admin/campaigns/:id/cancel */
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@Param('id') id: string) {
    return this.service.cancel(id);
  }
}

// -- Segments ----------------------------------------------------------------
@Controller('admin/segments')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class SegmentationController {
  constructor(private readonly service: SegmentationService) {}

  /** GET /admin/segments -- returns all segments with live counts */
  @Get()
  getSegments() {
    return this.service.getSegmentInfos();
  }

  /**
   * GET /admin/segments/:key/recipients
   * Phase 25: resolves a segment into the full recipient list so the wizard
   * can display individual checkboxes for targeted campaigns.
   */
  @Get(':key/recipients')
  getSegmentRecipients(@Param('key') key: string) {
    return this.service.resolve(key);
  }
}
