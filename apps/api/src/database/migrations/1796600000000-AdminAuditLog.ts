import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 40.7 — admin console audit log (who, when, what for every
 * data-changing admin action).
 */
export class AdminAuditLog1796600000000 implements MigrationInterface {
    name = 'AdminAuditLog1796600000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "admin_audit_logs" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "admin_user_id" character varying(255) NOT NULL, "action" character varying(80) NOT NULL, "method" character varying(10) NOT NULL, "path" character varying(300) NOT NULL, "target_id" character varying(255), "details" jsonb, "status_code" smallint NOT NULL, "success" boolean NOT NULL, "ip" character varying(64), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_admin_audit_logs_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_admin_audit_logs_created_at" ON "admin_audit_logs" ("created_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_admin_audit_logs_admin_created" ON "admin_audit_logs" ("admin_user_id", "created_at") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_admin_audit_logs_admin_created"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_admin_audit_logs_created_at"`);
        await queryRunner.query(`DROP TABLE "admin_audit_logs"`);
    }
}
