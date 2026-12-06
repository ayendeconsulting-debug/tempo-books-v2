import { Suspense } from 'react';
import type { Metadata } from 'next';
import { BillingClient } from './billing-client';

export const metadata: Metadata = { title: 'Billing' };

export default function BillingPage() {
  return <Suspense><BillingClient /></Suspense>;
}
