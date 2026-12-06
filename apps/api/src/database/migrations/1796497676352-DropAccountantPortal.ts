import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 40.2: accountant portal decoupled from v2.
 *
 * Drops the accountant firm tables (firms, firm staff, firm clients, access
 * requests, firm Smart Match runs, accountant audit log) and
 * businesses.created_by_firm_id. The portal code is preserved on the
 * archive/accountant-portal branch (tag v2-pre-40.2).
 *
 * down() recreates the empty tables, enums, indexes and foreign keys exactly
 * as InitialSchema created them. Dropped rows are not restored.
 */
export class DropAccountantPortal1796497676352 implements MigrationInterface {
  name = 'DropAccountantPortal1796497676352';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS "accountant_audit_log";
      DROP TABLE IF EXISTS "firm_client_access_requests";
      DROP TABLE IF EXISTS "firm_smart_match_runs";
      DROP TABLE IF EXISTS "firm_staff";
      DROP TABLE IF EXISTS "firm_clients";
      DROP TABLE IF EXISTS "accountant_firms";
      DROP TYPE IF EXISTS "public"."access_request_status";
      DROP TYPE IF EXISTS "public"."access_request_type";
      DROP TYPE IF EXISTS "public"."firm_smart_match_run_status";
      DROP TYPE IF EXISTS "public"."firm_staff_role";
      DROP TYPE IF EXISTS "public"."firm_client_status";
      ALTER TABLE "businesses" DROP COLUMN IF EXISTS "created_by_firm_id";
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "businesses" ADD "created_by_firm_id" uuid`);
    await queryRunner.query(`CREATE TYPE "public"."firm_client_status" AS ENUM('active', 'archived')`);
    await queryRunner.query(`CREATE TABLE "firm_clients" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "firm_id" uuid NOT NULL, "business_id" uuid NOT NULL, "status" "public"."firm_client_status" NOT NULL DEFAULT 'active', "added_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_d6ac8f136a76fc56cf965f41492" UNIQUE ("firm_id", "business_id"), CONSTRAINT "PK_3422ae1425cc5fdec28d77c3cb7" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_1eb1d405b171ce99d1b5c7b2d9" ON "firm_clients" ("business_id") `);
    await queryRunner.query(`CREATE INDEX "IDX_02568e3e90abbd01a8bb55dfce" ON "firm_clients" ("firm_id") `);
    await queryRunner.query(`CREATE TABLE "accountant_firms" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" character varying(255) NOT NULL, "subdomain" character varying(100) NOT NULL, "logo_url" text, "brand_colour" character varying(7), "owner_clerk_id" character varying(255) NOT NULL, "stripe_customer_id" character varying(255), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_46f7abc79a0928bbd210da53e47" UNIQUE ("subdomain"), CONSTRAINT "PK_9c76b73e0d74578a814d4cde681" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_46f7abc79a0928bbd210da53e4" ON "accountant_firms" ("subdomain") `);
    await queryRunner.query(`CREATE TYPE "public"."firm_staff_role" AS ENUM('firm_owner', 'staff')`);
    await queryRunner.query(`CREATE TABLE "firm_staff" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "firm_id" uuid NOT NULL, "clerk_user_id" character varying(255) NOT NULL, "role" "public"."firm_staff_role" NOT NULL DEFAULT 'staff', "invited_email" character varying(255), "invited_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "accepted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_733754a5a8f3172f23c00a24133" UNIQUE ("clerk_user_id"), CONSTRAINT "PK_b104b335177c640dd8ea7ac9b36" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_c5fa0d40e1e16ea30eaf400510" ON "firm_staff" ("firm_id") `);
    await queryRunner.query(`CREATE TYPE "public"."firm_smart_match_run_status" AS ENUM('running', 'complete', 'failed')`);
    await queryRunner.query(`CREATE TABLE "firm_smart_match_runs" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "firm_id" uuid NOT NULL, "initiated_by_user_id" character varying(255) NOT NULL, "client_count" integer NOT NULL, "clients_complete" integer NOT NULL DEFAULT '0', "status" "public"."firm_smart_match_run_status" NOT NULL DEFAULT 'running', "started_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "completed_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_657f792e18182ca0ce3a5d264a6" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_e56f0f76d3eb8d211f70b31228" ON "firm_smart_match_runs" ("firm_id", "started_at") `);
    await queryRunner.query(`CREATE TYPE "public"."access_request_type" AS ENUM('read', 'edit')`);
    await queryRunner.query(`CREATE TYPE "public"."access_request_status" AS ENUM('pending', 'approved', 'denied', 'expired')`);
    await queryRunner.query(`CREATE TABLE "firm_client_access_requests" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "firm_id" uuid NOT NULL, "business_id" uuid NOT NULL, "requested_by_clerk_id" character varying(255) NOT NULL, "access_type" "public"."access_request_type" NOT NULL DEFAULT 'edit', "status" "public"."access_request_status" NOT NULL DEFAULT 'pending', "access_note" character varying(500), "responded_at" TIMESTAMP WITH TIME ZONE, "expires_at" TIMESTAMP WITH TIME ZONE, "custom_expires_at" TIMESTAMP WITH TIME ZONE, "requested_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_b8799d0d3c14ea1642c8ae35355" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_2e49156b9c3289399dfeaea654" ON "firm_client_access_requests" ("status") `);
    await queryRunner.query(`CREATE INDEX "IDX_f3671eab367de989080e6e67c2" ON "firm_client_access_requests" ("business_id") `);
    await queryRunner.query(`CREATE INDEX "IDX_775c954b7ee0b5168b627bec08" ON "firm_client_access_requests" ("firm_id") `);
    await queryRunner.query(`CREATE TABLE "accountant_audit_log" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "business_id" uuid NOT NULL, "firm_id" uuid NOT NULL, "actor_clerk_id" character varying(255) NOT NULL, "actor_name" character varying(255) NOT NULL, "action" character varying(100) NOT NULL, "entity_type" character varying(100) NOT NULL, "entity_id" uuid NOT NULL, "before_snapshot" jsonb, "after_snapshot" jsonb, "performed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_3d9e972f6cf66ce52c49089c563" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_bd98a7cb487663b6ce2e6dcaad" ON "accountant_audit_log" ("business_id", "performed_at") `);
    await queryRunner.query(`CREATE INDEX "IDX_01f685309e41b52a6573f2ae06" ON "accountant_audit_log" ("firm_id") `);
    await queryRunner.query(`CREATE INDEX "IDX_9b8fdf8e5864e07cac2b8e9e63" ON "accountant_audit_log" ("business_id") `);
    await queryRunner.query(`ALTER TABLE "firm_clients" ADD CONSTRAINT "FK_02568e3e90abbd01a8bb55dfce2" FOREIGN KEY ("firm_id") REFERENCES "accountant_firms"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "firm_clients" ADD CONSTRAINT "FK_1eb1d405b171ce99d1b5c7b2d9d" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "firm_staff" ADD CONSTRAINT "FK_c5fa0d40e1e16ea30eaf4005106" FOREIGN KEY ("firm_id") REFERENCES "accountant_firms"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "firm_smart_match_runs" ADD CONSTRAINT "FK_af24a8a05f50f642257fb1a483f" FOREIGN KEY ("firm_id") REFERENCES "accountant_firms"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "firm_client_access_requests" ADD CONSTRAINT "FK_775c954b7ee0b5168b627bec080" FOREIGN KEY ("firm_id") REFERENCES "accountant_firms"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "firm_client_access_requests" ADD CONSTRAINT "FK_f3671eab367de989080e6e67c27" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "accountant_audit_log" ADD CONSTRAINT "FK_01f685309e41b52a6573f2ae066" FOREIGN KEY ("firm_id") REFERENCES "accountant_firms"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "accountant_audit_log" ADD CONSTRAINT "FK_9b8fdf8e5864e07cac2b8e9e631" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
  }
}
