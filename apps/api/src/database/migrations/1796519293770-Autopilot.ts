import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 40.8 — Autopilot.
 * New tables: merchant_memory, autopilot_rules, autopilot_events.
 * New columns on raw_transactions and plaid_accounts.ledger_account_id.
 * Copies classification_rules and personal_classification_rules into
 * autopilot_rules (old tables are kept, unchanged).
 */

export class Autopilot1796519293770 implements MigrationInterface {
    name = 'Autopilot1796519293770'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "merchant_memory" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "business_id" uuid NOT NULL, "merchant_key" character varying(120) NOT NULL, "display_name" character varying(160) NOT NULL, "choice_kind" character varying(20) NOT NULL DEFAULT 'category', "account_id" uuid, "tax_code_id" uuid, "is_personal" boolean, "personal_category_id" uuid, "business_use_pct" smallint, "confirmations" integer NOT NULL DEFAULT '0', "corrections" integer NOT NULL DEFAULT '0', "same_choice_streak" integer NOT NULL DEFAULT '0', "always_asked" boolean NOT NULL DEFAULT false, "last_choice_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_b40abf7def4c36827f988969604" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_134cc2dc994b9ba7ba493601b2" ON "merchant_memory" ("business_id", "merchant_key") `);
        await queryRunner.query(`CREATE TABLE "autopilot_rules" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "business_id" uuid NOT NULL, "name" character varying(160) NOT NULL, "conditions" jsonb NOT NULL DEFAULT '{}', "actions" jsonb NOT NULL DEFAULT '{}', "priority" integer NOT NULL DEFAULT '100', "source" character varying(20) NOT NULL DEFAULT 'manual', "is_active" boolean NOT NULL DEFAULT true, "match_count" integer NOT NULL DEFAULT '0', "last_matched_at" TIMESTAMP WITH TIME ZONE, "legacy_rule_id" uuid, "created_by" character varying(255), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_666970f29851d8b75ba2517bef8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_e7d0e1eb482e56a897f8a06353" ON "autopilot_rules" ("business_id", "is_active", "priority") `);
        await queryRunner.query(`CREATE TABLE "autopilot_events" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "business_id" uuid NOT NULL, "raw_transaction_id" uuid, "merchant_key" character varying(120), "action" character varying(20) NOT NULL, "score" smallint, "sources" jsonb, "detail" jsonb, "journal_entry_id" uuid, "user_id" character varying(255), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_120e846cc9929effd5f16e5934e" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_ed068501717663fffb1dd19830" ON "autopilot_events" ("raw_transaction_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_7ab0366c851b4bbdfea813c956" ON "autopilot_events" ("business_id", "created_at") `);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "merchant_key" character varying(120)`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "merchant_display" character varying(160)`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "source_ledger_account_id" uuid`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "autopilot_score" smallint`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "autopilot_action" character varying(20)`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "autopilot_held" jsonb`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "autopilot_sources" jsonb`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "suggested_kind" character varying(20)`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "suggested_transfer_raw_id" uuid`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "suggested_transfer_account_id" uuid`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "suggested_business_pct" smallint`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "suggested_invoice_id" uuid`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" ADD "suggested_rule_id" uuid`);
        await queryRunner.query(`ALTER TABLE "plaid_accounts" ADD "ledger_account_id" uuid`);
        await queryRunner.query(`CREATE INDEX "IDX_raw_transactions_business_merchant" ON "raw_transactions" ("business_id", "merchant_key") `);

        // ── Carry the old rules over to the one rules engine ──────────────
        await queryRunner.query(`
            INSERT INTO "autopilot_rules" ("business_id", "name", "conditions", "actions", "priority", "source", "is_active", "match_count", "legacy_rule_id", "created_by")
            SELECT cr."business_id",
                   LEFT(COALESCE(NULLIF(cr."name", ''), cr."match_value"), 160),
                   CASE cr."match_type"
                        WHEN 'vendor'  THEN jsonb_build_object('description_equals', cr."match_value")
                        WHEN 'account' THEN jsonb_build_object('plaid_account_id', cr."match_value")
                        ELSE jsonb_build_object('keyword', cr."match_value") END,
                   jsonb_strip_nulls(jsonb_build_object('account_id', cr."target_account_id", 'tax_code_id', cr."tax_code_id")),
                   cr."priority", 'migrated', cr."is_active", COALESCE(cr."match_count", 0), cr."id", 'migration'
              FROM "classification_rules" cr
             WHERE cr."match_value" IS NOT NULL AND cr."match_value" <> '' AND cr."target_account_id" IS NOT NULL`);
        await queryRunner.query(`
            INSERT INTO "autopilot_rules" ("business_id", "name", "conditions", "actions", "priority", "source", "is_active", "legacy_rule_id", "created_by")
            SELECT pr."business_id",
                   LEFT('Personal: ' || pr."match_value", 160),
                   CASE pr."match_type"
                        WHEN 'vendor' THEN jsonb_build_object('description_equals', pr."match_value")
                        ELSE jsonb_build_object('keyword', pr."match_value") END,
                   jsonb_build_object('is_personal', true, 'personal_category_id', pr."budget_category_id"),
                   pr."priority", 'migrated', pr."is_active", pr."id", 'migration'
              FROM "personal_classification_rules" pr
             WHERE pr."match_value" IS NOT NULL AND pr."match_value" <> ''`);

        // ── Remember which ledger account past lines came from ───────────
        await queryRunner.query(`
            UPDATE "raw_transactions" rt
               SET "source_ledger_account_id" = ct."source_account_id"
              FROM "classified_transactions" ct
             WHERE ct."raw_transaction_id" = rt."id"
               AND ct."source_account_id" IS NOT NULL
               AND ct."is_transfer" = false
               AND rt."source_ledger_account_id" IS NULL`);
        await queryRunner.query(`
            UPDATE "raw_transactions" rt
               SET "source_ledger_account_id" = a."id"
              FROM "accounts" a
             WHERE a."business_id" = rt."business_id"
               AND a."name" = rt."source_account_name"
               AND a."account_subtype" IN ('bank', 'credit_card')
               AND rt."source" <> 'plaid'
               AND rt."source_ledger_account_id" IS NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_raw_transactions_business_merchant"`);
        await queryRunner.query(`ALTER TABLE "plaid_accounts" DROP COLUMN "ledger_account_id"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "suggested_rule_id"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "suggested_invoice_id"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "suggested_business_pct"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "suggested_transfer_account_id"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "suggested_transfer_raw_id"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "suggested_kind"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "autopilot_sources"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "autopilot_held"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "autopilot_action"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "autopilot_score"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "source_ledger_account_id"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "merchant_display"`);
        await queryRunner.query(`ALTER TABLE "raw_transactions" DROP COLUMN "merchant_key"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_7ab0366c851b4bbdfea813c956"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_ed068501717663fffb1dd19830"`);
        await queryRunner.query(`DROP TABLE "autopilot_events"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e7d0e1eb482e56a897f8a06353"`);
        await queryRunner.query(`DROP TABLE "autopilot_rules"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_134cc2dc994b9ba7ba493601b2"`);
        await queryRunner.query(`DROP TABLE "merchant_memory"`);
    }

}
