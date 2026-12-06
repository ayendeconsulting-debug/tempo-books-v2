import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 40.9 C — lead sources.
 * - integration_settings: encrypted keys (Resend, HubSpot, Apollo, inbound webhook) and toggles
 * - leads: company_domain (dedupe), related_lead_id, hubspot_id, role_relevant (CASL cold)
 */
export class LeadIntegrations1796700200000 implements MigrationInterface {
    name = 'LeadIntegrations1796700200000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "integration_settings" (
            "key" character varying(80) NOT NULL,
            "value_encrypted" text, "last4" character varying(8), "value_plain" text,
            "updated_by" character varying(255),
            "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "PK_integration_settings_key" PRIMARY KEY ("key"))`);
        await queryRunner.query(`ALTER TABLE "leads"
            ADD COLUMN "company_domain" character varying(255),
            ADD COLUMN "related_lead_id" uuid,
            ADD COLUMN "hubspot_id" character varying(40),
            ADD COLUMN "role_relevant" boolean`);
        await queryRunner.query(`CREATE INDEX "IDX_leads_company_domain" ON "leads" ("company_domain")`);
        // Backfill domains (free mail stays null), then link later leads to the first from the same company.
        await queryRunner.query(`
            UPDATE "leads" SET "company_domain" = lower(split_part("email", '@', 2))
             WHERE lower(split_part("email", '@', 2)) NOT IN ('gmail.com','googlemail.com','yahoo.com','yahoo.ca','hotmail.com','hotmail.ca','outlook.com','live.com','live.ca','icloud.com','me.com','aol.com','proton.me','protonmail.com','msn.com','shaw.ca','rogers.com','sympatico.ca','bell.net')`);
        await queryRunner.query(`
            UPDATE "leads" l SET "related_lead_id" = f."id"
              FROM (SELECT DISTINCT ON ("company_domain") "id", "company_domain" FROM "leads"
                     WHERE "company_domain" IS NOT NULL AND "deleted_at" IS NULL ORDER BY "company_domain", "created_at") f
             WHERE l."company_domain" = f."company_domain" AND l."id" <> f."id"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_leads_company_domain"`);
        await queryRunner.query(`ALTER TABLE "leads" DROP COLUMN "company_domain", DROP COLUMN "related_lead_id", DROP COLUMN "hubspot_id", DROP COLUMN "role_relevant"`);
        await queryRunner.query(`DROP TABLE "integration_settings"`);
    }
}
