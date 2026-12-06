import type { Metadata } from 'next';
import { SystemClient } from './system-client';

export const metadata: Metadata = { title: 'System' };

export default function SystemPage() {
  return <SystemClient />;
}
