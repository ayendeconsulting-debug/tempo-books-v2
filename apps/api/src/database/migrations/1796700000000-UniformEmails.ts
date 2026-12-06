import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 40.9 A — one email layout.
 * - email_send_log: status becomes varchar (more states), error text,
 *   campaign/journey/contact links and delivery result timestamps.
 * - email_templates: block content, preview line, CASL category, stable
 *   key, approval and archive fields; html_body becomes optional.
 * - Every pre-40.9 HTML template is archived (kept for history, not
 *   deleted) and the old automation rules that sent them are switched off.
 *   Account emails now come from code (packages/emails).
 */
export class UniformEmails1796700000000 implements MigrationInterface {
    name = 'UniformEmails1796700000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "email_send_log" ALTER COLUMN "status" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "email_send_log" ALTER COLUMN "status" TYPE character varying(30) USING "status"::text`);
        await queryRunner.query(`ALTER TABLE "email_send_log" ALTER COLUMN "status" SET DEFAULT 'sent'`);
        await queryRunner.query(`DROP TYPE IF EXISTS "public"."email_send_log_status_enum"`);
        await queryRunner.query(`ALTER TABLE "email_send_log"
            ADD COLUMN "error_message" character varying(500),
            ADD COLUMN "campaign_id" uuid,
            ADD COLUMN "journey_id" uuid,
            ADD COLUMN "journey_step_id" uuid,
            ADD COLUMN "contact_id" uuid,
            ADD COLUMN "variant" character varying(4),
            ADD COLUMN "delivered_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "opened_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "clicked_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "bounced_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "complained_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "unsubscribed_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "converted_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`CREATE INDEX "IDX_email_send_log_to_email" ON "email_send_log" ("to_email", "sent_at")`);
        await queryRunner.query(`CREATE INDEX "IDX_email_send_log_resend_id" ON "email_send_log" ("resend_id")`);
        await queryRunner.query(`CREATE INDEX "IDX_email_send_log_campaign" ON "email_send_log" ("campaign_id")`);
        await queryRunner.query(`CREATE INDEX "IDX_email_send_log_journey" ON "email_send_log" ("journey_id")`);

        await queryRunner.query(`ALTER TABLE "email_templates"
            ADD COLUMN "key" character varying(80),
            ADD COLUMN "preview" character varying(255),
            ADD COLUMN "blocks" jsonb,
            ADD COLUMN "category" character varying(20) NOT NULL DEFAULT 'tips',
            ADD COLUMN "needs_approval" boolean NOT NULL DEFAULT false,
            ADD COLUMN "approved_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "approved_by" character varying(255),
            ADD COLUMN "archived_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "email_templates" ADD CONSTRAINT "UQ_email_templates_key" UNIQUE ("key")`);
        await queryRunner.query(`ALTER TABLE "email_templates" ALTER COLUMN "html_body" DROP NOT NULL`);

        // Archive every pre-40.9 HTML template (nothing is deleted).
        await queryRunner.query(`UPDATE "email_templates" SET "is_active" = false, "archived_at" = now() WHERE "blocks" IS NULL`);
        // The old rules all pointed at those templates.
        await queryRunner.query(`UPDATE "automation_rules" SET "is_active" = false`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`UPDATE "email_templates" SET "html_body" = '' WHERE "html_body" IS NULL`);
        await queryRunner.query(`ALTER TABLE "email_templates" ALTER COLUMN "html_body" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "email_templates" DROP CONSTRAINT "UQ_email_templates_key"`);
        await queryRunner.query(`ALTER TABLE "email_templates" DROP COLUMN "key", DROP COLUMN "preview", DROP COLUMN "blocks", DROP COLUMN "category", DROP COLUMN "needs_approval", DROP COLUMN "approved_at", DROP COLUMN "approved_by", DROP COLUMN "archived_at"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_email_send_log_journey"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_email_send_log_campaign"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_email_send_log_resend_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_email_send_log_to_email"`);
        await queryRunner.query(`ALTER TABLE "email_send_log" DROP COLUMN "error_message", DROP COLUMN "campaign_id", DROP COLUMN "journey_id", DROP COLUMN "journey_step_id", DROP COLUMN "contact_id", DROP COLUMN "variant", DROP COLUMN "delivered_at", DROP COLUMN "opened_at", DROP COLUMN "clicked_at", DROP COLUMN "bounced_at", DROP COLUMN "complained_at", DROP COLUMN "unsubscribed_at", DROP COLUMN "converted_at"`);
        await queryRunner.query(`DELETE FROM "email_send_log" WHERE "status" NOT IN ('sent','failed','skipped_unsubscribed')`);
        await queryRunner.query(`CREATE TYPE "public"."email_send_log_status_enum" AS ENUM('sent', 'failed', 'skipped_unsubscribed')`);
        await queryRunner.query(`ALTER TABLE "email_send_log" ALTER COLUMN "status" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "email_send_log" ALTER COLUMN "status" TYPE "public"."email_send_log_status_enum" USING "status"::"public"."email_send_log_status_enum"`);
        await queryRunner.query(`ALTER TABLE "email_send_log" ALTER COLUMN "status" SET DEFAULT 'sent'`);
    }
}
