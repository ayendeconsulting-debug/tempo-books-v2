import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 40.3: Basic / Pro / Business plans, no free trial, team invites.
 *
 * Data mapping (up):
 *   plan    starter -> basic, accountant -> business, pro -> pro
 *   status  trialing ending more than 60 days out (demo accounts) -> active + is_comp
 *           other trialing -> incomplete (must check out; no trial any more)
 *           trial_expired_readonly, archived -> read_only
 *           active, past_due, cancelled unchanged
 *   readonly_started_at -> read_only_since
 *   businesses.mode follows the plan for businesses that are paid or comp.
 *
 * down() restores the old enums and columns. Trial dates cannot be recovered;
 * comp rows go back to 'trialing' with trial_ends_at = current_period_end.
 */
export class PlansAndTeam1796497677352 implements MigrationInterface {
  name = 'PlansAndTeam1796497677352';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── New subscription columns ───────────────────────────────────────────
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "past_due_since" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "read_only_since" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "cancel_at_period_end" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "scheduled_change_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "stripe_schedule_id" character varying(255)`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "is_comp" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "comp_note" character varying(255)`);

    // ── Carry over data before the old columns go ──────────────────────────
    await queryRunner.query(`UPDATE "subscriptions" SET "read_only_since" = COALESCE("readonly_started_at", "archived_at", "updated_at") WHERE "status" IN ('trial_expired_readonly', 'archived')`);
    await queryRunner.query(`UPDATE "subscriptions" SET "past_due_since" = "updated_at" WHERE "status" = 'past_due'`);
    await queryRunner.query(`UPDATE "subscriptions" SET "is_comp" = true, "comp_note" = 'Demo account', "current_period_end" = COALESCE("current_period_end", "trial_ends_at") WHERE "status" = 'trialing' AND "stripe_subscription_id" IS NULL AND "trial_ends_at" > now() + interval '60 days'`);

    // ── Plan enum: starter/pro/accountant -> basic/pro/business ────────────
    await queryRunner.query(`ALTER TYPE "public"."subscriptions_plan_enum" RENAME TO "subscriptions_plan_enum_old"`);
    await queryRunner.query(`CREATE TYPE "public"."subscriptions_plan_enum" AS ENUM('basic', 'pro', 'business')`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "plan" DROP DEFAULT`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "plan" TYPE "public"."subscriptions_plan_enum" USING (CASE "plan"::text WHEN 'starter' THEN 'basic' WHEN 'accountant' THEN 'business' ELSE "plan"::text END)::"public"."subscriptions_plan_enum"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "plan" SET DEFAULT 'basic'`);
    await queryRunner.query(`DROP TYPE "public"."subscriptions_plan_enum_old"`);

    // ── Status enum ────────────────────────────────────────────────────────
    await queryRunner.query(`ALTER TYPE "public"."subscriptions_status_enum" RENAME TO "subscriptions_status_enum_old"`);
    await queryRunner.query(`CREATE TYPE "public"."subscriptions_status_enum" AS ENUM('incomplete', 'active', 'past_due', 'read_only', 'cancelled')`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "status" DROP DEFAULT`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "status" TYPE "public"."subscriptions_status_enum" USING (CASE
        WHEN "status"::text = 'trialing' AND "is_comp" THEN 'active'
        WHEN "status"::text = 'trialing' THEN 'incomplete'
        WHEN "status"::text IN ('trial_expired_readonly', 'archived') THEN 'read_only'
        ELSE "status"::text END)::"public"."subscriptions_status_enum"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "status" SET DEFAULT 'incomplete'`);
    await queryRunner.query(`DROP TYPE "public"."subscriptions_status_enum_old"`);

    // Scheduled downgrades use the new plan enum, so add them after it exists.
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "scheduled_plan" "public"."subscriptions_plan_enum"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "scheduled_billing_cycle" "public"."subscriptions_billing_cycle_enum"`);

    // ── Drop trial columns ─────────────────────────────────────────────────
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "card_collected_at"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "trial_reminder_sent_at"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "mbg_ends_at"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "trial_type"`);
    await queryRunner.query(`DROP TYPE "public"."subscriptions_trial_type_enum"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "readonly_started_at"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "archived_at"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "trial_ends_at"`);

    // ── Business mode follows the plan ─────────────────────────────────────
    await queryRunner.query(`UPDATE "businesses" b SET "mode" = (CASE s."plan"::text WHEN 'basic' THEN 'personal' WHEN 'pro' THEN 'freelancer' ELSE 'business' END)::"public"."business_mode"
        FROM "subscriptions" s WHERE s."business_id" = b."id" AND s."status" <> 'incomplete'`);

    // ── Team members ───────────────────────────────────────────────────────
    await queryRunner.query(`CREATE TYPE "public"."team_role" AS ENUM('accountant', 'viewer')`);
    await queryRunner.query(`CREATE TYPE "public"."team_member_status" AS ENUM('pending', 'active', 'revoked', 'removed', 'expired')`);
    await queryRunner.query(`CREATE TABLE "team_members" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "business_id" uuid NOT NULL, "email" character varying(255) NOT NULL, "role" "public"."team_role" NOT NULL, "status" "public"."team_member_status" NOT NULL DEFAULT 'pending', "clerk_invitation_id" character varying(255), "clerk_user_id" character varying(255), "invited_by_clerk_id" character varying(255) NOT NULL, "access_expires_at" TIMESTAMP WITH TIME ZONE, "invited_at" TIMESTAMP WITH TIME ZONE, "accepted_at" TIMESTAMP WITH TIME ZONE, "ended_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_ca3eae89dcf20c9fd95bf7460aa" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_dcf4d2ee266c9000ad512e96b0" ON "team_members" ("clerk_invitation_id") `);
    await queryRunner.query(`CREATE INDEX "IDX_e511b09fc391be5719651a77d1" ON "team_members" ("clerk_user_id") `);
    await queryRunner.query(`CREATE INDEX "IDX_575cc883e0075938ab34ab8dac" ON "team_members" ("business_id", "status") `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "team_members"`);
    await queryRunner.query(`DROP TYPE "public"."team_member_status"`);
    await queryRunner.query(`DROP TYPE "public"."team_role"`);

    // Restore trial columns (dates are not recoverable except for comp rows).
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "trial_ends_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "archived_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "readonly_started_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`CREATE TYPE "public"."subscriptions_trial_type_enum" AS ENUM('none', 'no_card_14d', 'mbg_30d')`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "trial_type" "public"."subscriptions_trial_type_enum"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "mbg_ends_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "trial_reminder_sent_at" text`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "card_collected_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`UPDATE "subscriptions" SET "readonly_started_at" = "read_only_since"`);
    await queryRunner.query(`UPDATE "subscriptions" SET "trial_ends_at" = "current_period_end", "trial_type" = 'none' WHERE "is_comp"`);

    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "scheduled_billing_cycle"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "scheduled_plan"`);

    await queryRunner.query(`ALTER TYPE "public"."subscriptions_status_enum" RENAME TO "subscriptions_status_enum_new"`);
    await queryRunner.query(`CREATE TYPE "public"."subscriptions_status_enum" AS ENUM('trialing', 'active', 'past_due', 'cancelled', 'trial_expired_readonly', 'archived')`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "status" DROP DEFAULT`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "status" TYPE "public"."subscriptions_status_enum" USING (CASE
        WHEN "is_comp" THEN 'trialing'
        WHEN "status"::text = 'incomplete' THEN 'trialing'
        WHEN "status"::text = 'read_only' THEN 'trial_expired_readonly'
        ELSE "status"::text END)::"public"."subscriptions_status_enum"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "status" SET DEFAULT 'trialing'`);
    await queryRunner.query(`DROP TYPE "public"."subscriptions_status_enum_new"`);

    await queryRunner.query(`ALTER TYPE "public"."subscriptions_plan_enum" RENAME TO "subscriptions_plan_enum_new"`);
    await queryRunner.query(`CREATE TYPE "public"."subscriptions_plan_enum" AS ENUM('starter', 'pro', 'accountant')`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "plan" DROP DEFAULT`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "plan" TYPE "public"."subscriptions_plan_enum" USING (CASE "plan"::text WHEN 'basic' THEN 'starter' WHEN 'business' THEN 'pro' ELSE "plan"::text END)::"public"."subscriptions_plan_enum"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" ALTER COLUMN "plan" SET DEFAULT 'starter'`);
    await queryRunner.query(`DROP TYPE "public"."subscriptions_plan_enum_new"`);

    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "comp_note"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "is_comp"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "stripe_schedule_id"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "scheduled_change_at"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "cancel_at_period_end"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "read_only_since"`);
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "past_due_since"`);
  }
}
