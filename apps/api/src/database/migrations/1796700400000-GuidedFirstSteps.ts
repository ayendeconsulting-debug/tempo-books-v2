import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 40.10 — guided first steps.
 * - onboarding_progress: checklist state per business (steps first done, hide, finished, sample switch)
 * - user_page_tips: first-visit page tips dismissed, per user
 * - the prebuilt Onboarding journey follows the checklist: nudge the open step after 1 and 3 days,
 *   stop when setup is complete (goal setup.completed)
 */
export class GuidedFirstSteps1796700400000 implements MigrationInterface {
    name = 'GuidedFirstSteps1796700400000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "onboarding_progress" (
            "business_id" uuid NOT NULL,
            "plan" character varying(20),
            "steps" jsonb NOT NULL DEFAULT '{}',
            "hidden_at" TIMESTAMP WITH TIME ZONE,
            "completed_at" TIMESTAMP WITH TIME ZONE,
            "finished_at" TIMESTAMP WITH TIME ZONE,
            "sample_mode" boolean NOT NULL DEFAULT false,
            "sample_started_at" TIMESTAMP WITH TIME ZONE,
            "sample_cleared_at" TIMESTAMP WITH TIME ZONE,
            "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "PK_onboarding_progress_business" PRIMARY KEY ("business_id"),
            CONSTRAINT "FK_onboarding_progress_business" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE)`);

        await queryRunner.query(`CREATE TABLE "user_page_tips" (
            "user_id" character varying(255) NOT NULL,
            "page" character varying(40) NOT NULL,
            "dismissed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "PK_user_page_tips" PRIMARY KEY ("user_id", "page"))`);

        await queryRunner.query(`UPDATE "journeys" SET
            "description" = $1,
            "goal_events" = '["setup.completed","subscription.cancelled"]'::jsonb,
            "steps" = $2::jsonb,
            "updated_at" = now()
          WHERE "key" = 'onboarding'`, [ONBOARDING_DESCRIPTION, JSON.stringify(ONBOARDING_STEPS)]);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`UPDATE "journeys" SET
            "description" = $1,
            "goal_events" = '["subscription.cancelled"]'::jsonb,
            "steps" = $2::jsonb,
            "updated_at" = now()
          WHERE "key" = 'onboarding'`, [OLD_DESCRIPTION, JSON.stringify(OLD_STEPS)]);
        await queryRunner.query(`DROP TABLE "user_page_tips"`);
        await queryRunner.query(`DROP TABLE "onboarding_progress"`);
    }
}

const D = 24 * 60;

export const ONBOARDING_DESCRIPTION = 'Follows the getting started checklist: after 1 day and again after 3 days, one email about the next open step. Stops as soon as setup is complete.';
export const ONBOARDING_STEPS = [
    { id: 'w1', type: 'wait', minutes: 1 * D },
    { id: 'c1', type: 'condition', check: { kind: 'setup_complete' }, if_true: 'exit', if_false: 'next' },
    { id: 's1', type: 'send', email_id: 'setup_nudge', props: { day: 1 } },
    { id: 'w2', type: 'wait', minutes: 2 * D },
    { id: 'c2', type: 'condition', check: { kind: 'setup_complete' }, if_true: 'exit', if_false: 'next' },
    { id: 's2', type: 'send', email_id: 'setup_nudge', props: { day: 3 } },
];

const OLD_DESCRIPTION = 'After setup: a nudge to connect the bank on day 2 (skipped if connected), then a first-win tip once Autopilot is working.';
const OLD_STEPS = [
    { id: 'w1', type: 'wait', minutes: 2 * D },
    { id: 'c1', type: 'condition', check: { kind: 'has_bank' }, if_true: { step: 'w2' }, if_false: 'next' },
    { id: 's1', type: 'send', template_key: 'onboarding_connect_bank' },
    { id: 'w2', type: 'wait', minutes: 3 * D },
    { id: 'c2', type: 'condition', check: { kind: 'autopilot_active' }, if_true: 'next', if_false: 'exit' },
    { id: 's2', type: 'send', template_key: 'onboarding_first_win' },
];
