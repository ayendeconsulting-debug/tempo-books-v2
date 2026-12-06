import { getBusinessSettings, getSubscriptionStatus, getProvinces, getTeam } from './actions';
import { SettingsClient } from '@/components/settings-client';

export default async function SettingsPage() {
  const [business, subscriptionResult, provincesResult, teamResult] = await Promise.all([
    getBusinessSettings(),
    getSubscriptionStatus(),
    getProvinces(),
    getTeam(),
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
    />
  );
}
