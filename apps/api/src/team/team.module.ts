import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { TeamMember } from '../entities/team-member.entity';
import { Business } from '../entities/business.entity';
import { Subscription } from '../entities/subscription.entity';
import { AuditLog } from '../entities/audit-log.entity';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';
import { CLERK_TEAM_API, ClerkTeamGateway } from './clerk-team.gateway';
import { TeamAccessJob, TeamAccessProcessor, TEAM_ACCESS_QUEUE } from './team-access.processor';

@Module({
  imports: [
    TypeOrmModule.forFeature([TeamMember, Business, Subscription, AuditLog]),
    BullModule.registerQueue({ name: TEAM_ACCESS_QUEUE }),
  ],
  controllers: [TeamController],
  providers: [
    TeamService,
    ClerkTeamGateway,
    { provide: CLERK_TEAM_API, useExisting: ClerkTeamGateway },
    TeamAccessProcessor,
    TeamAccessJob,
  ],
  exports: [TeamService],
})
export class TeamModule {}
