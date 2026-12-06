import { Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { AdminGuard } from '../admin/admin.guard';
import { CommandCenterModule } from '../command-center/command-center.module';
import { InboundLeadsController, IntegrationsController } from './integrations.controller';
import { LeadSourcesService } from './lead-sources.service';

const SYNC_QUEUE = 'integrations-sync';

@Injectable()
export class IntegrationsSyncScheduler implements OnModuleInit {
  private readonly logger = new Logger(IntegrationsSyncScheduler.name);
  constructor(@InjectQueue(SYNC_QUEUE) private readonly queue: Queue) {}
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    void this.queue.add('hubspot', {}, { repeat: { pattern: '*/15 * * * *' }, jobId: 'hubspot-sync', removeOnComplete: 20, removeOnFail: 20 })
      .catch((err) => this.logger.error(`Could not schedule HubSpot sync: ${(err as Error).message}`));
  }
}

/** Every 15 minutes: import new HubSpot contacts (only when the toggle is on). */
@Processor(SYNC_QUEUE)
export class IntegrationsSyncProcessor extends WorkerHost {
  constructor(private readonly sources: LeadSourcesService) { super(); }
  async process(): Promise<void> {
    await this.sources.syncHubSpot();
  }
}

/** Phase 40.9 C — lead sources: inbound webhook, HubSpot, Apollo, Integrations page. */
@Module({
  imports: [BullModule.registerQueue({ name: SYNC_QUEUE }), CommandCenterModule],
  controllers: [IntegrationsController, InboundLeadsController],
  providers: [AdminGuard, LeadSourcesService, IntegrationsSyncScheduler, IntegrationsSyncProcessor],
})
export class IntegrationsModule {}
