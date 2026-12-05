import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * The account_balances materialized view is now created by migration
 * (src/database/migrations/*-AccountBalancesView.ts), not at boot.
 * This service only checks that it exists and warns if migrations
 * have not been run.
 */
@Injectable()
export class DatabaseInitService implements OnModuleInit {
  private readonly logger = new Logger(DatabaseInitService.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit() {
    try {
      const rows = await this.dataSource.query(
        `SELECT 1 FROM pg_matviews WHERE matviewname = 'account_balances'`,
      );
      if (rows.length === 0) {
        this.logger.warn(
          'account_balances materialized view missing — run migrations (pnpm --filter api migration:run)',
        );
      }
    } catch (error) {
      this.logger.warn(`Materialized view check: ${error.message}`);
    }
  }
}
