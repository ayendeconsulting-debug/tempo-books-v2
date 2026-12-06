import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { AiModule } from '../ai/ai.module';
import { AdminGuard } from '../admin/admin.guard';
import { CommandCenterModule } from '../command-center/command-center.module';
import { EmailSendLog } from '../command-center/email-send-log.entity';
import { Lead } from '../command-center/lead.entity';
import { Contact } from './contact.entity';
import { GrowthEvent } from './growth-event.entity';
import { GrowthSettings } from './growth-settings.entity';
import { Journey } from './journey.entity';
import { JourneyEnrollment } from './journey-enrollment.entity';
import { JourneysService } from './journeys.service';
import { JourneySeedService } from './journey-seed.service';
import { GrowthEventsProcessor } from './growth-events.processor';
import { GROWTH_RUNNER_QUEUE, GrowthRunnerProcessor, GrowthRunnerScheduler } from './growth-runner.processor';
import { GrowthAdminService } from './growth-admin.service';
import { GrowthController } from './growth.controller';
import { ResendWebhookController } from './resend-webhook.controller';

/**
 * Phase 40.9 B — hands-off campaigns: journeys, the event consumer, the
 * minute/daily runner, prebuilt journeys, Resend results and the admin API.
 * (Bus, contacts and the sending gate live in the global GrowthBusModule.)
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Contact, GrowthEvent, GrowthSettings, Journey, JourneyEnrollment, EmailSendLog, Lead]),
    BullModule.registerQueue({ name: GROWTH_RUNNER_QUEUE }),
    CommandCenterModule,
    AiModule,
  ],
  controllers: [GrowthController, ResendWebhookController],
  providers: [
    AdminGuard,
    JourneysService,
    JourneySeedService,
    GrowthEventsProcessor,
    GrowthRunnerProcessor,
    GrowthRunnerScheduler,
    GrowthAdminService,
  ],
  exports: [JourneysService],
})
export class GrowthModule {}
