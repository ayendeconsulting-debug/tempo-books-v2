import { getBusinessSettings, getSubscriptionStatus, getProvinces, getTeam, getMyReferral } from './actions';
import { SettingsClient } from '@/components/settings-client';
import { getAutopilotStats, getAutopilotSummary } from '@/app/(app)/transactions/autopilot-actions';

export default async function SettingsPage() {
  const [business, subscriptionResult, provincesResult, teamResult, statsResult, summaryResult, referralResult] = await Promise.all([
    getBusinessSettings(),
    getSubscriptionStatus(),
    getProvinces(),
    getTeam(),
    getAutopilotStats(),
    getAutopilotSummary(),
    getMyReferral(),
  ]);

  const subscription = subscriptionResult?.success ? subscriptionResult.data : null;
  const provinces    = provincesResult?.success ? provincesResult.data : [];
  const team         = teamResult.success ? teamResult.data : null;

  return (
    <SettingsClient
      business={business}
      subscription={subscription}
      provinces={provinces ?? []}
      team={team}
      referral={referralResult.success ? referralResult.data ?? null : null}
      autopilot={{
        stats: statsResult.success ? statsResult.data : null,
        summary: summaryResult.success ? summaryResult.data : null,
      }}
    />
  );
}
