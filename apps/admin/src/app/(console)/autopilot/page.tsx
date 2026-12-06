import type { Metadata } from 'next';
import { AutopilotClient } from './autopilot-client';

export const metadata: Metadata = { title: 'Autopilot' };

export default function AutopilotPage() {
  return <AutopilotClient />;
}
