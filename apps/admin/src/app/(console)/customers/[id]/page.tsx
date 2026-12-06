import type { Metadata } from 'next';
import { BusinessDetailClient } from './business-detail-client';

export const metadata: Metadata = { title: 'Business' };

export default async function BusinessDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BusinessDetailClient id={id} />;
}
