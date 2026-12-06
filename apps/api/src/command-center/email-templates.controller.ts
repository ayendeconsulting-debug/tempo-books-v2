import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../admin/admin.guard';
import { EmailTemplatesService, CreateTemplateDto, UpdateTemplateDto } from './email-templates.service';
import { EmailPreviewsService } from './email-previews.service';

@Controller('admin/templates')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class EmailTemplatesController {
  constructor(private readonly service: EmailTemplatesService, private readonly previews: EmailPreviewsService) {}

  @Get()
  findAll(@Query('archived') archived?: string) {
    return this.service.findAll(archived === '1');
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateTemplateDto, @Req() req: any) {
    return this.service.create(dto, req.user?.userId);
  }

  /** Live preview of unsaved editor content. */
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  previewDraft(@Body() body: { subject?: string; preview?: string; blocks?: any[]; vars?: Record<string, string> }) {
    return this.service.preview(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTemplateDto, @Req() req: any) {
    return this.service.update(id, dto, req.user?.userId);
  }

  /** Soft disable. */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  deactivate(@Param('id') id: string) {
    return this.service.setActive(id, false);
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  reactivate(@Param('id') id: string) {
    return this.service.setActive(id, true);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  approve(@Param('id') id: string, @Req() req: any) {
    return this.service.approve(id, req.user?.userId);
  }

  @Post(':id/preview')
  @HttpCode(HttpStatus.OK)
  preview(@Param('id') id: string, @Body() body: { vars?: Record<string, string> }) {
    return this.service.preview({ id, vars: body?.vars });
  }

  /** Send to the signed-in admin's own email only. */
  @Post(':id/test')
  @HttpCode(HttpStatus.OK)
  async test(@Param('id') id: string, @Req() req: any) {
    const to = await this.previews.adminEmail(req.user?.userId);
    if (!to) throw new BadRequestException('Could not find your email address.');
    const r = await this.service.sendTest(id, to);
    return { ...r, to };
  }

  /** Permanent delete (typed confirmation in the console). */
  @Post(':id/delete')
  @HttpCode(HttpStatus.OK)
  hardDelete(@Param('id') id: string) {
    return this.service.hardDelete(id);
  }
}
