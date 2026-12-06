import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { TeamService } from './team.service';

export const TEAM_ACCESS_QUEUE = 'team-access';

/** Daily: end team access past its end date and pick up accepted invites. */
@Processor(TEAM_ACCESS_QUEUE)
export class TeamAccessProcessor extends WorkerHost {
  private readonly logger = new Logger(TeamAccessProcessor.name);

  constructor(private readonly team: TeamService) {
    super();
  }

  async process(): Promise<void> {
    const expired = await this.team.expireDue();
    await this.team.syncPending();
    this.logger.log(`Team access check done - ${expired} expired`);
  }
}

@Injectable()
export class TeamAccessJob implements OnModuleInit {
  private readonly logger = new Logger(TeamAccessJob.name);

  constructor(@InjectQueue(TEAM_ACCESS_QUEUE) private readonly queue: Queue) {}

  async onModuleInit(): Promise<void> {
    await this.queue.add('daily-team-access', {}, { repeat: { pattern: '30 9 * * *' }, removeOnComplete: 10, removeOnFail: 5 });
    this.logger.log('Team access check registered - daily at 09:30 UTC');
  }
}
