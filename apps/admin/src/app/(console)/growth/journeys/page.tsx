import type { Metadata } from 'next';
import { JourneysClient } from './journeys-client';

export const metadata: Metadata = { title: 'Journeys' };

export default function JourneysPage() {
  return <JourneysClient />;
}
