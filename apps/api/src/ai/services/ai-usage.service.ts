import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiUsageLog } from '../../entities/ai-usage-log.entity';

@Injectable()
export class AiUsageService {
  constructor(
    @InjectRepository(AiUsageLog)
    private readonly usageRepo: Repository<AiUsageLog>,
  ) {}

  /**
   * Count AI usage for a single business in the current calendar month.
   */
  async getBusinessUsage(businessId: string, monthStart: Date): Promise<number> {
    return this.usageRepo
      .createQueryBuilder('log')
      .where('log.business_id = :businessId', { businessId })
      .andWhere('log.used_at >= :monthStart', { monthStart })
      .getCount();
  }

  /**
   * Returns the start of the current calendar month (UTC).
   */
  getCurrentMonthStart(): Date {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
}
