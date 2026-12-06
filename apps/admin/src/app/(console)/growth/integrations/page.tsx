import type { Metadata } from 'next';
import { IntegrationsClient } from './integrations-client';

export const metadata: Metadata = { title: 'Integrations' };

export default function IntegrationsPage() {
  // Public API address for the inbound webhook instructions (API_URL may be a private network address).
  return <IntegrationsClient apiBase={process.env.PUBLIC_API_URL ?? ''} />;
}
