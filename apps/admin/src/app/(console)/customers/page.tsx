import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BusinessesClient } from './businesses-client';

export const metadata: Metadata = { title: 'Businesses' };

export default function BusinessesPage() {
  return <Suspense><BusinessesClient /></Suspense>;
}
