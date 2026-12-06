import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { AutopilotService } from './autopilot.service';

export interface AutopilotJobData {
  businessId: string;
  rawTxIds?: string[];
  importBatchId?: string;
}

/**
 * Phase 40.8 — runs Autopilot after an import or a bank sync.
 * Keeps the queue name 'smart-match-batch' so the import and Plaid jobs
 * that already enqueue it need no change.
 */
@Processor('smart-match-batch')
export class AutopilotProcessor extends WorkerHost {
  private readonly logger = new Logger(AutopilotProcessor.name);

  constructor(private readonly autopilot: AutopilotService) {
    super();
  }

  async process(job: Job<AutopilotJobData>): Promise<void> {
    const { businessId, rawTxIds, importBatchId } = job.data;
    const res = await this.autopilot.run(businessId, { rawIds: rawTxIds, importBatchId });
    this.logger.log(`Autopilot job ${job.id} for ${businessId}: ${res.auto_posted} posted, ${res.suggested} suggested, ${res.review} to review`);
  }
}
