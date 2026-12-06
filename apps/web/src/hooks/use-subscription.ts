'use client';

import { useState, useEffect } from 'react';
import { hasFeature, type Feature, type Plan } from '@tempo/core';
import { livePlan, type SubscriptionView } from '@/lib/subscription-types';

interface UseSubscriptionResult {
  /** Plan the business can use now (null before checkout). */
  plan: Plan | null;
  subscription: SubscriptionView | null;
  loading: boolean;
  can: (feature: Feature) => boolean;
}

export function useSubscription(): UseSubscriptionResult {
  const [subscription, setSubscription] = useState<SubscriptionView | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/proxy/billing/subscription', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (!cancelled) setSubscription(data); })
      .catch(() => undefined)
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const plan = livePlan(subscription);
  return { plan, subscription, loading, can: (f) => hasFeature(plan, f) };
}
