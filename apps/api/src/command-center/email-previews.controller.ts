import { Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../admin/admin.guard';
import { EmailPreviewsService } from './email-previews.service';

@Controller('admin/emails')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class EmailPreviewsController {
  constructor(private readonly service: EmailPreviewsService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Get(':id/preview')
  preview(@Param('id') id: string) {
    return this.service.preview(id);
  }

  @Post(':id/test')
  @HttpCode(HttpStatus.OK)
  test(@Param('id') id: string, @Req() req: any) {
    return this.service.sendTest(id, req.user?.userId);
  }
}
