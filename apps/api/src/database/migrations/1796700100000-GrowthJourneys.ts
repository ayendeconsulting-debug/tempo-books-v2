import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 40.9 B + E — hands-off campaigns.
 * - contacts (one row per address, with CASL consent type/source/date/expiry)
 * - journeys + journey_enrollments (trigger -> steps, goal exits)
 * - growth_settings (pause-all, daily cap, 3-day gap, sending window)
 * - growth_events (event log for goals and reporting)
 * - email_campaigns: recurring, subject A/B, status becomes varchar
 * - campaign_recipients: variant + run number, status becomes varchar
 */
export class GrowthJourneys1796700100000 implements MigrationInterface {
    name = 'GrowthJourneys1796700100000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "contacts" (
            "id" uuid NOT NULL DEFAULT gen_random_uuid(),
            "email" character varying(255) NOT NULL,
            "first_name" character varying(100), "last_name" character varying(100), "company" character varying(255),
            "company_domain" character varying(255),
            "timezone" character varying(64) NOT NULL DEFAULT 'America/Toronto',
            "kind" character varying(20) NOT NULL DEFAULT 'other',
            "lead_id" uuid, "business_id" uuid, "partner_id" uuid,
            "consent_type" character varying(20) NOT NULL DEFAULT 'none',
            "consent_source" character varying(120),
            "consent_at" TIMESTAMP WITH TIME ZONE, "consent_expires_at" TIMESTAMP WITH TIME ZONE,
            "unsubscribed_at" TIMESTAMP WITH TIME ZONE, "bounced_at" TIMESTAMP WITH TIME ZONE, "complained_at" TIMESTAMP WITH TIME ZONE,
            "tags" jsonb NOT NULL DEFAULT '[]', "attributes" jsonb NOT NULL DEFAULT '{}',
            "last_marketing_at" TIMESTAMP WITH TIME ZONE,
            "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "UQ_contacts_email" UNIQUE ("email"),
            CONSTRAINT "PK_contacts_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_contacts_company_domain" ON "contacts" ("company_domain")`);

        await queryRunner.query(`CREATE TABLE "journeys" (
            "id" uuid NOT NULL DEFAULT gen_random_uuid(),
            "key" character varying(80),
            "name" character varying(160) NOT NULL,
            "description" character varying(500),
            "trigger_event" character varying(80) NOT NULL,
            "trigger_filter" jsonb,
            "goal_events" jsonb NOT NULL DEFAULT '[]',
            "kind" character varying(20) NOT NULL DEFAULT 'marketing',
            "reentry_days" integer,
            "steps" jsonb NOT NULL DEFAULT '[]',
            "is_active" boolean NOT NULL DEFAULT false,
            "activated_at" TIMESTAMP WITH TIME ZONE, "activated_by" character varying(255),
            "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "UQ_journeys_key" UNIQUE ("key"),
            CONSTRAINT "PK_journeys_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_journeys_trigger" ON "journeys" ("trigger_event")`);

        await queryRunner.query(`CREATE TABLE "journey_enrollments" (
            "id" uuid NOT NULL DEFAULT gen_random_uuid(),
            "journey_id" uuid NOT NULL,
            "contact_id" uuid NOT NULL,
            "email" character varying(255) NOT NULL,
            "status" character varying(20) NOT NULL DEFAULT 'active',
            "step_index" integer NOT NULL DEFAULT 0,
            "next_run_at" TIMESTAMP WITH TIME ZONE,
            "vars" jsonb NOT NULL DEFAULT '{}',
            "exit_reason" character varying(120),
            "last_error" character varying(500),
            "enrolled_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            "finished_at" TIMESTAMP WITH TIME ZONE,
            CONSTRAINT "PK_journey_enrollments_id" PRIMARY KEY ("id"),
            CONSTRAINT "FK_journey_enrollments_journey" FOREIGN KEY ("journey_id") REFERENCES "journeys"("id") ON DELETE CASCADE,
            CONSTRAINT "FK_journey_enrollments_contact" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE)`);
        await queryRunner.query(`CREATE INDEX "IDX_journey_enrollments_journey_contact" ON "journey_enrollments" ("journey_id", "contact_id")`);
        await queryRunner.query(`CREATE INDEX "IDX_journey_enrollments_due" ON "journey_enrollments" ("status", "next_run_at")`);

        await queryRunner.query(`CREATE TABLE "growth_settings" (
            "id" integer NOT NULL,
            "paused" boolean NOT NULL DEFAULT false,
            "daily_cap" integer NOT NULL DEFAULT 500,
            "marketing_gap_days" integer NOT NULL DEFAULT 3,
            "window_start_hour" integer NOT NULL DEFAULT 8,
            "window_end_hour" integer NOT NULL DEFAULT 21,
            "default_timezone" character varying(64) NOT NULL DEFAULT 'America/Toronto',
            "large_send_threshold" integer NOT NULL DEFAULT 250,
            "wait_scale" double precision NOT NULL DEFAULT 1,
            "test_mode" boolean NOT NULL DEFAULT false,
            "bank_reminder_days" integer NOT NULL DEFAULT 3,
            "lead_lost_days" integer NOT NULL DEFAULT 60,
            "updated_by" character varying(255),
            "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "PK_growth_settings_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`INSERT INTO "growth_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING`);

        await queryRunner.query(`CREATE TABLE "growth_events" (
            "id" uuid NOT NULL DEFAULT gen_random_uuid(),
            "type" character varying(80) NOT NULL,
            "email" character varying(255),
            "payload" jsonb NOT NULL DEFAULT '{}',
            "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "PK_growth_events_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_growth_events_type" ON "growth_events" ("type")`);
        await queryRunner.query(`CREATE INDEX "IDX_growth_events_email_type" ON "growth_events" ("email", "type", "created_at")`);

        // Campaigns: status to varchar (new states), recurring + A/B columns.
        await queryRunner.query(`ALTER TABLE "email_campaigns" ALTER COLUMN "status" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "email_campaigns" ALTER COLUMN "status" TYPE character varying(20) USING "status"::text`);
        await queryRunner.query(`ALTER TABLE "email_campaigns" ALTER COLUMN "status" SET DEFAULT 'draft'`);
        await queryRunner.query(`DROP TYPE IF EXISTS "public"."email_campaigns_status_enum"`);
        await queryRunner.query(`ALTER TABLE "email_campaigns"
            ADD COLUMN "recurrence" character varying(10) NOT NULL DEFAULT 'none',
            ADD COLUMN "next_run_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "last_run_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "run_count" integer NOT NULL DEFAULT 0,
            ADD COLUMN "subject_b" character varying(255),
            ADD COLUMN "ab_test_pct" integer NOT NULL DEFAULT 20,
            ADD COLUMN "ab_decide_hours" integer NOT NULL DEFAULT 4,
            ADD COLUMN "ab_winner" character varying(1),
            ADD COLUMN "ab_decide_at" TIMESTAMP WITH TIME ZONE`);

        await queryRunner.query(`ALTER TABLE "campaign_recipients" ALTER COLUMN "status" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "campaign_recipients" ALTER COLUMN "status" TYPE character varying(20) USING "status"::text`);
        await queryRunner.query(`ALTER TABLE "campaign_recipients" ALTER COLUMN "status" SET DEFAULT 'pending'`);
        await queryRunner.query(`DROP TYPE IF EXISTS "public"."campaign_recipients_status_enum"`);
        await queryRunner.query(`ALTER TABLE "campaign_recipients"
            ADD COLUMN "variant" character varying(1),
            ADD COLUMN "run_number" integer NOT NULL DEFAULT 1`);
        await queryRunner.query(`CREATE INDEX "IDX_campaign_recipients_campaign_email" ON "campaign_recipients" ("campaign_id", "email")`);

        // Journey step ids are short strings, not uuids.
        await queryRunner.query(`ALTER TABLE "email_send_log" ALTER COLUMN "journey_step_id" TYPE character varying(40) USING "journey_step_id"::text`);

        // CASL backfill: one contact per known address, with the consent we can prove.
        // Paying customers: implied (purchase), 2 years from their subscription start.
        await queryRunner.query(`
            INSERT INTO "contacts" ("email", "kind", "business_id", "consent_type", "consent_source", "consent_at", "consent_expires_at")
            SELECT DISTINCT ON (lower(s.customer_email)) lower(s.customer_email), 'customer', s.business_id,
                   CASE WHEN s.status IN ('active','past_due','read_only','cancelled') AND s.is_comp = false THEN 'implied_purchase' ELSE 'implied_inquiry' END,
                   'backfill: subscription', s.created_at,
                   s.created_at + CASE WHEN s.status IN ('active','past_due','read_only','cancelled') AND s.is_comp = false THEN INTERVAL '730 days' ELSE INTERVAL '183 days' END
              FROM "subscriptions" s
             WHERE s.customer_email IS NOT NULL AND s.customer_email <> ''
             ORDER BY lower(s.customer_email), s.created_at DESC
            ON CONFLICT ("email") DO NOTHING`);
        // Leads: inbound = implied (inquiry) 6 months; cold and partnership = cold (published business address only).
        await queryRunner.query(`
            INSERT INTO "contacts" ("email", "first_name", "last_name", "company", "kind", "lead_id", "consent_type", "consent_source", "consent_at", "consent_expires_at")
            SELECT DISTINCT ON (lower(l.email)) lower(l.email), l.first_name, l.last_name, l.company, 'lead', l.id,
                   CASE WHEN l.type = 'inbound' THEN 'implied_inquiry' ELSE 'cold' END,
                   'backfill: lead ' || l.source, l.created_at,
                   CASE WHEN l.type = 'inbound' THEN l.created_at + INTERVAL '183 days' ELSE NULL END
              FROM "leads" l
             WHERE l.deleted_at IS NULL AND l.email IS NOT NULL AND l.email <> ''
             ORDER BY lower(l.email), l.created_at DESC
            ON CONFLICT ("email") DO UPDATE SET "lead_id" = EXCLUDED."lead_id",
                "first_name" = COALESCE("contacts"."first_name", EXCLUDED."first_name"),
                "last_name" = COALESCE("contacts"."last_name", EXCLUDED."last_name"),
                "company" = COALESCE("contacts"."company", EXCLUDED."company")`);
        // Unsubscribe-from-everything carries over immediately.
        await queryRunner.query(`
            UPDATE "contacts" c SET "unsubscribed_at" = p."updated_at"
              FROM "email_preferences" p
             WHERE lower(p."email") = c."email" AND p."unsubscribed_all" = true`);
        await queryRunner.query(`
            INSERT INTO "contacts" ("email", "unsubscribed_at", "consent_source")
            SELECT lower(p."email"), p."updated_at", 'backfill: unsubscribe'
              FROM "email_preferences" p WHERE p."unsubscribed_all" = true
            ON CONFLICT ("email") DO NOTHING`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`UPDATE "email_send_log" SET "journey_step_id" = NULL`);
        await queryRunner.query(`ALTER TABLE "email_send_log" ALTER COLUMN "journey_step_id" TYPE uuid USING NULL`);
        await queryRunner.query(`DROP INDEX "public"."IDX_campaign_recipients_campaign_email"`);
        await queryRunner.query(`ALTER TABLE "campaign_recipients" DROP COLUMN "variant", DROP COLUMN "run_number"`);
        await queryRunner.query(`UPDATE "campaign_recipients" SET "status" = 'failed' WHERE "status" NOT IN ('pending','sent','failed')`);
        await queryRunner.query(`CREATE TYPE "public"."campaign_recipients_status_enum" AS ENUM('pending', 'sent', 'failed')`);
        await queryRunner.query(`ALTER TABLE "campaign_recipients" ALTER COLUMN "status" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "campaign_recipients" ALTER COLUMN "status" TYPE "public"."campaign_recipients_status_enum" USING "status"::"public"."campaign_recipients_status_enum"`);
        await queryRunner.query(`ALTER TABLE "campaign_recipients" ALTER COLUMN "status" SET DEFAULT 'pending'`);

        await queryRunner.query(`ALTER TABLE "email_campaigns" DROP COLUMN "recurrence", DROP COLUMN "next_run_at", DROP COLUMN "last_run_at", DROP COLUMN "run_count", DROP COLUMN "subject_b", DROP COLUMN "ab_test_pct", DROP COLUMN "ab_decide_hours", DROP COLUMN "ab_winner", DROP COLUMN "ab_decide_at"`);
        await queryRunner.query(`UPDATE "email_campaigns" SET "status" = 'draft' WHERE "status" NOT IN ('draft','scheduled','sending','sent','cancelled')`);
        await queryRunner.query(`CREATE TYPE "public"."email_campaigns_status_enum" AS ENUM('draft', 'scheduled', 'sending', 'sent', 'cancelled')`);
        await queryRunner.query(`ALTER TABLE "email_campaigns" ALTER COLUMN "status" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "email_campaigns" ALTER COLUMN "status" TYPE "public"."email_campaigns_status_enum" USING "status"::"public"."email_campaigns_status_enum"`);
        await queryRunner.query(`ALTER TABLE "email_campaigns" ALTER COLUMN "status" SET DEFAULT 'draft'`);

        await queryRunner.query(`DROP TABLE "growth_events"`);
        await queryRunner.query(`DROP TABLE "growth_settings"`);
        await queryRunner.query(`DROP TABLE "journey_enrollments"`);
        await queryRunner.query(`DROP TABLE "journeys"`);
        await queryRunner.query(`DROP TABLE "contacts"`);
    }
}
