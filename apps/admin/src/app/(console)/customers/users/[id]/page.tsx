import type { Metadata } from 'next';
import { UserDetailClient } from './user-detail-client';

export const metadata: Metadata = { title: 'User' };

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <UserDetailClient id={id} />;
}
