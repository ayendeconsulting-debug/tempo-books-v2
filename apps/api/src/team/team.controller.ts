import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { IsEmail, IsIn, IsISO8601, IsOptional, ValidateIf } from 'class-validator';
import { Request } from 'express';
import { Roles } from '../auth/roles.decorator';
import { TeamRole } from '../entities/team-member.entity';
import { TeamService } from './team.service';

export class InviteTeamMemberDto {
  @IsEmail()
  email: string;

  @IsIn(['accountant', 'viewer'])
  role: TeamRole;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsISO8601()
  access_expires_at?: string | null;
}

export class SetTeamExpiryDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsISO8601()
  access_expires_at: string | null;
}

/** Settings → Team. Owner-only writes; anyone in the business can see the list. */
@Controller('team')
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  list(@Req() req: Request) {
    return this.team.list(req.user!.businessId, { userId: req.user!.userId, role: req.user!.role });
  }

  @Roles('admin')
  @Post('invite')
  invite(@Req() req: Request, @Body() dto: InviteTeamMemberDto) {
    return this.team.invite(req.user!.businessId, req.user!.userId, dto);
  }

  @Roles('admin')
  @Post(':id/resend')
  resend(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.team.resend(req.user!.businessId, req.user!.userId, id);
  }

  @Roles('admin')
  @Post(':id/revoke')
  revoke(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.team.revoke(req.user!.businessId, req.user!.userId, id);
  }

  @Roles('admin')
  @Delete(':id')
  remove(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.team.remove(req.user!.businessId, req.user!.userId, id);
  }

  @Roles('admin')
  @Patch(':id/expiry')
  setExpiry(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetTeamExpiryDto) {
    return this.team.setExpiry(req.user!.businessId, req.user!.userId, id, dto.access_expires_at ?? null);
  }
}
