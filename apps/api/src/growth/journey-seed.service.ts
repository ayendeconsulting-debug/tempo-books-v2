import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Journey, type JourneyStep } from './journey.entity';

type Prebuilt = Pick<Journey, 'key' | 'name' | 'description' | 'trigger_event' | 'trigger_filter' | 'goal_events' | 'kind' | 'reentry_days'> & {
  steps: JourneyStep[];
  /** Account notices (transactional) start on; every marketing journey starts off. */
  active?: boolean;
};

const H = 60;
const D = 24 * H;

/**
 * Phase 40.9 B — prebuilt journeys. Seeded once by key, marketing ones OFF by default:
 * Ade turns each on with one switch in Growth, Journeys. After seeding,
 * edits in the admin are never overwritten.
 */
export const PREBUILT_JOURNEYS: Prebuilt[] = [
  {
    key: 'checkout_recovery',
    name: 'Checkout recovery',
    description: 'Checkout not finished: reminders at about 1 hour, 1 day and 3 days. Stops the moment they pay.',
    trigger_event: 'checkout.abandoned', trigger_filter: null, goal_events: ['payment.succeeded'], kind: 'marketing', reentry_days: 30,
    steps: [
      { id: 'r1', type: 'send', email_id: 'checkout_reminder', props: { step: 1 } },
      { id: 'w1', type: 'wait', minutes: 23 * H },
      { id: 'c1', type: 'condition', check: { kind: 'is_paying' }, if_true: 'exit', if_false: 'next' },
      { id: 'r2', type: 'send', email_id: 'checkout_reminder', props: { step: 2 } },
      { id: 'w2', type: 'wait', minutes: 2 * D },
      { id: 'c2', type: 'condition', check: { kind: 'is_paying' }, if_true: 'exit', if_false: 'next' },
      { id: 'r3', type: 'send', email_id: 'checkout_reminder', props: { step: 3 } },
    ],
  },
  {
    key: 'onboarding',
    name: 'Onboarding',
    description: 'Follows the getting started checklist: after 1 day and again after 3 days, one email about the next open step. Stops as soon as setup is complete.',
    trigger_event: 'onboarding.completed', trigger_filter: null, goal_events: ['setup.completed', 'subscription.cancelled'], kind: 'marketing', reentry_days: null,
    steps: [
      { id: 'w1', type: 'wait', minutes: 1 * D },
      { id: 'c1', type: 'condition', check: { kind: 'setup_complete' }, if_true: 'exit', if_false: 'next' },
      { id: 's1', type: 'send', email_id: 'setup_nudge', props: { day: 1 } },
      { id: 'w2', type: 'wait', minutes: 2 * D },
      { id: 'c2', type: 'condition', check: { kind: 'setup_complete' }, if_true: 'exit', if_false: 'next' },
      { id: 's2', type: 'send', email_id: 'setup_nudge', props: { day: 3 } },
    ],
  },
  {
    key: 'dunning',
    name: 'Dunning (failed payment)',
    description: 'The first failed-payment email goes out right away from billing. This adds reminders on day 3 and day 7 while still past due. Ends on payment.',
    trigger_event: 'payment.failed', trigger_filter: null, goal_events: ['payment.succeeded', 'subscription.cancelled'], kind: 'transactional', reentry_days: 14,
    steps: [
      { id: 'w1', type: 'wait', minutes: 3 * D },
      { id: 'c1', type: 'condition', check: { kind: 'past_due' }, if_true: 'next', if_false: 'exit' },
      { id: 's1', type: 'send', email_id: 'payment_failed' },
      { id: 'w2', type: 'wait', minutes: 4 * D },
      { id: 'c2', type: 'condition', check: { kind: 'past_due' }, if_true: 'next', if_false: 'exit' },
      { id: 's2', type: 'send', email_id: 'payment_failed' },
    ],
  },
  {
    key: 'win_back',
    name: 'Win-back',
    description: 'One email 30 days after cancelling, unless they already came back.',
    trigger_event: 'subscription.cancelled', trigger_filter: null, goal_events: ['payment.succeeded'], kind: 'marketing', reentry_days: 180,
    steps: [
      { id: 'w1', type: 'wait', minutes: 30 * D },
      { id: 'c1', type: 'condition', check: { kind: 'is_paying' }, if_true: 'exit', if_false: 'next' },
      { id: 's1', type: 'send', template_key: 'win_back' },
    ],
  },
  {
    key: 'upgrade_nudge',
    name: 'Upgrade nudge',
    description: 'A Basic customer hits a plan limit: one email explaining what Pro adds. At most once a month.',
    trigger_event: 'plan.limit_reached', trigger_filter: { plan: 'basic' }, goal_events: [], kind: 'marketing', reentry_days: 30,
    steps: [
      { id: 's1', type: 'send', template_key: 'upgrade_nudge' },
    ],
  },
  {
    key: 'lead_nurture',
    name: 'Inbound lead nurture',
    description: 'New inbound lead: how Tempo works on day 2, an offer to answer questions on day 6. Stops when they reply or sign up.',
    trigger_event: 'lead.created', trigger_filter: null, goal_events: ['lead.replied', 'user.signed_up', 'payment.succeeded'], kind: 'marketing', reentry_days: null,
    steps: [
      { id: 'u1', type: 'update_lead', status: 'nurturing' },
      { id: 'w1', type: 'wait', minutes: 2 * D },
      { id: 's1', type: 'send', template_key: 'lead_nurture_1' },
      { id: 'w2', type: 'wait', minutes: 4 * D },
      { id: 's2', type: 'send', template_key: 'lead_nurture_2' },
    ],
  },
  {
    key: 'partner_onboarding',
    name: 'Partner onboarding',
    description: 'Partner approved: tips for a first referral 3 days later.',
    trigger_event: 'partner.approved', trigger_filter: null, goal_events: ['referral.signed_up'], kind: 'marketing', reentry_days: null,
    steps: [
      { id: 'w1', type: 'wait', minutes: 3 * D },
      { id: 's1', type: 'send', template_key: 'partner_onboarding_tips' },
    ],
  },
  {
    key: 'ai_cap_warning',
    name: 'AI allowance notice (80%)',
    description: 'Account notice when a business has used 80% of its monthly AI allowance. Once a month.',
    trigger_event: 'ai.cap_warning', trigger_filter: null, goal_events: [], kind: 'transactional', reentry_days: 25, active: true,
    steps: [{ id: 's1', type: 'send', email_id: 'ai_cap_warning' }],
  },
  {
    key: 'ai_cap_reached',
    name: 'AI allowance notice (used up)',
    description: 'Account notice when the monthly AI allowance is used up. Once a month.',
    trigger_event: 'ai.cap_reached', trigger_filter: null, goal_events: [], kind: 'transactional', reentry_days: 25, active: true,
    steps: [{ id: 's1', type: 'send', email_id: 'ai_cap_warning' }],
  },
  {
    key: 'cold_intro',
    name: 'Cold intro (Apollo, CASL-limited)',
    description: 'One short note to a cold lead in a relevant role, with sender ID, address and one-click unsubscribe. Never follows up on its own.',
    trigger_event: 'lead.cold_created', trigger_filter: null, goal_events: ['lead.replied', 'user.signed_up'], kind: 'cold', reentry_days: null,
    steps: [
      { id: 's1', type: 'send', template_key: 'cold_intro' },
      { id: 'u1', type: 'update_lead', status: 'contacted' },
    ],
  },
];

@Injectable()
export class JourneySeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(JourneySeedService.name);
  constructor(@InjectRepository(Journey) private readonly repo: Repository<Journey>) {}

  async onApplicationBootstrap() {
    try {
      let added = 0;
      for (const p of PREBUILT_JOURNEYS) {
        if (await this.repo.findOne({ where: { key: p.key! } })) continue;
        const { active, ...row } = p;
        await this.repo.save(this.repo.create({ ...row, is_active: !!active, activated_at: active ? new Date() : null, activated_by: active ? 'seed' : null }));
        added++;
      }
      if (added) this.logger.log(`Seeded ${added} prebuilt journeys (marketing ones off)`);
    } catch (err) {
      this.logger.error(`Journey seed failed: ${(err as Error).message}`);
    }
  }
}
