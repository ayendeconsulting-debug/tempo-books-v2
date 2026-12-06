import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { DataSource, Repository } from 'typeorm';
import { Business } from '../entities/business.entity';
import { MailerService } from '../command-center/mailer.service';
import { AutopilotService } from './autopilot.service';

export const AUTOPILOT_WEEKLY_QUEUE = 'autopilot-weekly';

/**
 * Phase 40.9 — weekly Autopilot summary email, Mondays 13:00 UTC
 * (8 or 9 a.m. Toronto). Only businesses where Autopilot did something
 * that week; owners can turn it off with settings.autopilot.weekly_email.
 */
@Processor(AUTOPILOT_WEEKLY_QUEUE)
export class AutopilotWeeklyProcessor extends WorkerHost {
  private readonly logger = new Logger(AutopilotWeeklyProcessor.name);

  constructor(
    @InjectRepository(Business) private readonly businessRepo: Repository<Business>,
    private readonly dataSource: DataSource,
    private readonly autopilot: AutopilotService,
    private readonly mailer: MailerService,
  ) {
    super();
  }

  async process(): Promise<void> {
    const rows: { business_id: string; email: string }[] = await this.dataSource.query(
      `SELECT DISTINCT e.business_id, s.customer_email AS email
         FROM autopilot_events e
         JOIN subscriptions s ON s.business_id = e.business_id
         JOIN businesses b ON b.id = e.business_id
        WHERE e.created_at >= now() - INTERVAL '7 days'
          AND s.customer_email IS NOT NULL
          AND s.status IN ('active', 'past_due')
          AND b.deleted_at IS NULL
          AND COALESCE(b.settings->'autopilot'->>'weekly_email', 'true') <> 'false'`,
    );
    let sent = 0;
    for (const r of rows) {
      try {
        const business = await this.businessRepo.findOne({ where: { id: r.business_id } });
        if (!business) continue;
        const s = await this.autopilot.summary(r.business_id);
        const handled = s.auto_posted + s.confirmed + s.corrected;
        if (!handled && !s.waiting) continue;
        const app = this.mailer.appUrl();
        await this.mailer.send('autopilot_weekly', r.email, {
          firstName: 'there',
          businessName: business.name,
          weekLabel: new Date(s.since).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Toronto' }),
          handled,
          needsReview: s.waiting,
          minutesSaved: s.auto_posted * 0.75,
          highlights: [
            ...s.top_merchants.slice(0, 3).map((m) => `Filed ${m.count} ${m.merchant} transaction${m.count === 1 ? '' : 's'}`),
            ...s.new_rules.slice(0, 2).map((n) => `Learned a new rule: ${n.when} → ${n.then}`),
          ],
          reviewUrl: `${app}/autopilot`,
        }, { trigger: 'autopilot:weekly' });
        sent++;
      } catch (err) {
        this.logger.error(`Weekly summary failed for ${r.business_id}: ${(err as Error).message}`);
      }
    }
    this.logger.log(`Weekly Autopilot summary sent to ${sent} business(es)`);
  }
}

@Injectable()
export class AutopilotWeeklyJob implements OnModuleInit {
  private readonly logger = new Logger(AutopilotWeeklyJob.name);
  constructor(@InjectQueue(AUTOPILOT_WEEKLY_QUEUE) private readonly queue: Queue) {}

  async onModuleInit(): Promise<void> {
    await this.queue.add('weekly-autopilot-summary', {}, { repeat: { pattern: '0 13 * * 1' }, removeOnComplete: 10, removeOnFail: 5 });
    this.logger.log('Weekly Autopilot summary registered - Mondays 13:00 UTC');
  }
}
