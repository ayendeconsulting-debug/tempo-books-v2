import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * account_balances materialized view (previously created at boot by
 * DatabaseInitService). Sums posted journal lines per account/business.
 */
export class AccountBalancesView1796497675352 implements MigrationInterface {
  name = 'AccountBalancesView1796497675352';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE MATERIALIZED VIEW IF NOT EXISTS account_balances AS
      SELECT
        jl.account_id,
        jl.business_id,
        SUM(jl.debit_amount)  AS total_debits,
        SUM(jl.credit_amount) AS total_credits,
        SUM(jl.debit_amount) - SUM(jl.credit_amount) AS balance
      FROM journal_lines jl
      INNER JOIN journal_entries je ON je.id = jl.journal_entry_id
      WHERE je.status = 'posted'
      GROUP BY jl.account_id, jl.business_id
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS account_balances_account_id_business_id_idx
      ON account_balances (account_id, business_id)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS account_balances_account_id_business_id_idx`,
    );
    await queryRunner.query(`DROP MATERIALIZED VIEW IF EXISTS account_balances`);
  }
}
