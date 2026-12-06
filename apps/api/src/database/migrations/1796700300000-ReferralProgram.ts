import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 40.9 D — referrals and partner payouts.
 * - referral_partners: applications (status, company, audience), payout details, fraud review hold
 * - referral_commissions: 30-day hold, Stripe invoice link, payout batch, refunds seen
 * - partner_payout_batches: monthly batches Ade approves and pays himself
 * - referral_codes / customer_referrals: customer give-get (friend 50% off, referrer 1 month credit)
 */
export class ReferralProgram1796700300000 implements MigrationInterface {
    name = 'ReferralProgram1796700300000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "referral_partners"
            ADD COLUMN "status" character varying(20) NOT NULL DEFAULT 'approved',
            ADD COLUMN "company" character varying(255),
            ADD COLUMN "website" character varying(255),
            ADD COLUMN "audience" text,
            ADD COLUMN "applied_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "decided_at" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN "decided_by" character varying(255),
            ADD COLUMN "decision_reason" text,
            ADD COLUMN "payout_method" character varying(20),
            ADD COLUMN "payout_email" character varying(255),
            ADD COLUMN "review_hold" boolean NOT NULL DEFAULT false,
            ADD COLUMN "fraud_flags" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`CREATE INDEX "IDX_referral_partners_status" ON "referral_partners" ("status")`);

        await queryRunner.query(`ALTER TABLE "referral_commissions"
            ADD COLUMN "hold_until" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (now() + interval '30 days'),
            ADD COLUMN "stripe_invoice_id" character varying(80),
            ADD COLUMN "payout_batch_id" uuid,
            ADD COLUMN "refunded_cents" integer NOT NULL DEFAULT 0,
            ADD COLUMN "note" text`);
        // Commission already owed keeps its 30-day hold from when it was earned.
        await queryRunner.query(`UPDATE "referral_commissions" SET "hold_until" = "created_at" + interval '30 days'`);
        await queryRunner.query(`CREATE INDEX "IDX_referral_commissions_batch" ON "referral_commissions" ("payout_batch_id")`);
        await queryRunner.query(`CREATE INDEX "IDX_referral_commissions_invoice" ON "referral_commissions" ("stripe_invoice_id")`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_referral_commissions_invoice" ON "referral_commissions" ("partner_id", "stripe_invoice_id")
            WHERE "stripe_invoice_id" IS NOT NULL AND "commission_amount" > 0`);

        await queryRunner.query(`CREATE TABLE "partner_payout_batches" (
            "id" uuid NOT NULL DEFAULT gen_random_uuid(),
            "month" date NOT NULL,
            "status" character varying(20) NOT NULL DEFAULT 'draft',
            "total" numeric(12,2) NOT NULL DEFAULT 0,
            "partner_count" integer NOT NULL DEFAULT 0,
            "line_count" integer NOT NULL DEFAULT 0,
            "created_by" character varying(255),
            "approved_at" TIMESTAMP WITH TIME ZONE, "approved_by" character varying(255),
            "paid_at" TIMESTAMP WITH TIME ZONE, "paid_by" character varying(255), "paid_note" text,
            "cancelled_at" TIMESTAMP WITH TIME ZONE,
            "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "PK_partner_payout_batches_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_partner_payout_batches_month" ON "partner_payout_batches" ("month") WHERE "status" <> 'cancelled'`);

        await queryRunner.query(`CREATE TABLE "referral_codes" (
            "business_id" uuid NOT NULL,
            "code" character varying(50) NOT NULL,
            "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "PK_referral_codes_business" PRIMARY KEY ("business_id"),
            CONSTRAINT "UQ_referral_codes_code" UNIQUE ("code"))`);

        await queryRunner.query(`CREATE TABLE "customer_referrals" (
            "id" uuid NOT NULL DEFAULT gen_random_uuid(),
            "referrer_business_id" uuid NOT NULL,
            "code" character varying(50) NOT NULL,
            "referred_user_id" character varying(255) NOT NULL,
            "referred_business_id" uuid,
            "referred_email" character varying(255),
            "status" character varying(20) NOT NULL DEFAULT 'signed_up',
            "discount_coupon" character varying(80),
            "first_invoice_id" character varying(80),
            "first_paid_at" TIMESTAMP WITH TIME ZONE,
            "credit_due_at" TIMESTAMP WITH TIME ZONE,
            "credit_cents" integer,
            "credited_at" TIMESTAMP WITH TIME ZONE,
            "stripe_balance_txn" character varying(80),
            "void_reason" text,
            "fraud_flags" jsonb NOT NULL DEFAULT '[]',
            "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "PK_customer_referrals_id" PRIMARY KEY ("id"),
            CONSTRAINT "UQ_customer_referrals_user" UNIQUE ("referred_user_id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_customer_referrals_referrer" ON "customer_referrals" ("referrer_business_id")`);
        await queryRunner.query(`CREATE INDEX "IDX_customer_referrals_referred" ON "customer_referrals" ("referred_business_id")`);
        await queryRunner.query(`CREATE INDEX "IDX_customer_referrals_due" ON "customer_referrals" ("status", "credit_due_at")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "customer_referrals"`);
        await queryRunner.query(`DROP TABLE "referral_codes"`);
        await queryRunner.query(`DROP TABLE "partner_payout_batches"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_referral_commissions_invoice"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_referral_commissions_invoice"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_referral_commissions_batch"`);
        await queryRunner.query(`ALTER TABLE "referral_commissions" DROP COLUMN "hold_until", DROP COLUMN "stripe_invoice_id", DROP COLUMN "payout_batch_id", DROP COLUMN "refunded_cents", DROP COLUMN "note"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_referral_partners_status"`);
        await queryRunner.query(`ALTER TABLE "referral_partners" DROP COLUMN "status", DROP COLUMN "company", DROP COLUMN "website", DROP COLUMN "audience",
            DROP COLUMN "applied_at", DROP COLUMN "decided_at", DROP COLUMN "decided_by", DROP COLUMN "decision_reason",
            DROP COLUMN "payout_method", DROP COLUMN "payout_email", DROP COLUMN "review_hold", DROP COLUMN "fraud_flags"`);
    }
}
