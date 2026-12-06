import type { Metadata } from 'next';
import { DemosClient } from './demos-client';

export const metadata: Metadata = { title: 'Demos' };

export default function DemosPage() {
  return <DemosClient />;
}
