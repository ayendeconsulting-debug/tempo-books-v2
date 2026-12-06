import type { Metadata } from 'next';
import { ReferralsClient } from './referrals-client';

export const metadata: Metadata = { title: 'Referrals' };

export default function ReferralsPage() {
  return <ReferralsClient />;
}
