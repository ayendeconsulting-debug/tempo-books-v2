import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { pastDueDaysLeft } from '@tempo/core';
import { Subscription } from '../entities/subscription.entity';
import { aiCallCap } from './ai-cap';
import { AiUsageLog } from '../entities/ai-usage-log.entity';

export type AlertSeverity = 'info' | 'warning' | 'danger';

export interface AlertState {
  type: string;
  severity: AlertSeverity;
  message: string;
  ctaLabel: string;
  ctaUrl: string;
}


@Injectable()
export class BillingAlertService {
  constructor(
    @InjectRepository(Subscription)
    private readonly subscriptionRepo: Repository<Subscription>,
    @InjectRepository(AiUsageLog)
    private readonly aiUsageLogRepo: Repository<AiUsageLog>,
  ) {}

  async computeAlerts(businessId: string): Promise<AlertState[]> {
    const alerts: AlertState[] = [];

    const subscription = await this.subscriptionRepo.findOne({
      where: { business_id: businessId },
    });

    // No subscription record yet — nothing to alert on.
    if (!subscription) return alerts;

    const frontendUrl = process.env.FRONTEND_URL || 'https://gettempo.ca';
    const portalUrl   = `${frontendUrl}/settings`;

    // ── Payment failed ──────────────────────────────────────────────────────
    if (subscription.status === 'past_due') {
      const days = pastDueDaysLeft(subscription.past_due_since);
      alerts.push({
        type:     'payment_failed',
        severity: 'danger',
        message:  days > 0
          ? `Your last payment failed. Update your payment details within ${days} day${days === 1 ? '' : 's'} to keep making changes.`
          : 'Your last payment failed. Update your payment details to keep making changes.',
        ctaLabel: 'Update Payment',
        ctaUrl:   portalUrl,
      });
    }

    // ── Read only ───────────────────────────────────────────────────────────
    if (subscription.status === 'read_only') {
      alerts.push({
        type:     'read_only',
        severity: 'danger',
        message:  'Your books are read only because a payment failed. Nothing is lost: update your payment details to make changes again.',
        ctaLabel: 'Update payment',
        ctaUrl:   portalUrl,
      });
    }

    // ── Subscription ended ──────────────────────────────────────────────────
    if (subscription.status === 'cancelled') {
      alerts.push({
        type:     'subscription_cancelled',
        severity: 'danger',
        message:  'Your subscription has ended, so your books are read only. Nothing is lost.',
        ctaLabel: 'Choose a plan',
        ctaUrl:   portalUrl,
      });
    }

    // ── Cancellation booked ─────────────────────────────────────────────────
    if (subscription.status === 'active' && subscription.cancel_at_period_end && subscription.current_period_end) {
      alerts.push({
        type:     'cancel_scheduled',
        severity: 'info',
        message:  `Your subscription ends on ${subscription.current_period_end.toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' })}. Your books stay available to view after that.`,
        ctaLabel: 'Keep my plan',
        ctaUrl:   portalUrl,
      });
    }

    // ── AI usage alerts ─────────────────────────────────────────────────────
    const cap = aiCallCap(subscription);
    if (cap > 0) {
      const now        = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

      const usageCount = await this.aiUsageLogRepo
        .createQueryBuilder('log')
        .where('log.business_id = :businessId', { businessId })
        .andWhere('log.used_at >= :monthStart', { monthStart })
        .getCount();

      const usagePct = cap > 0 ? usageCount / cap : 0;

      if (usagePct >= 1) {
        alerts.push({
          type:     'ai_cap_reached',
          severity: 'danger',
          message:  `You've used all ${cap} AI calls for this month. They reset on the 1st, or upgrade for more.`,
          ctaLabel: 'Upgrade Plan',
          ctaUrl:   portalUrl,
        });
      } else if (usagePct >= 0.8) {
        alerts.push({
          type:     'ai_cap_warning',
          severity: 'warning',
          message:  `You've used ${usageCount} of ${cap} AI calls this month (${Math.round(usagePct * 100)}%).`,
          ctaLabel: 'Upgrade Plan',
          ctaUrl:   portalUrl,
        });
      }
    }

    // Sort: danger first, then warning, then info.
    const order: Record<AlertSeverity, number> = { danger: 0, warning: 1, info: 2 };
    alerts.sort((a, b) => order[a.severity] - order[b.severity]);

    return alerts;
  }
}

