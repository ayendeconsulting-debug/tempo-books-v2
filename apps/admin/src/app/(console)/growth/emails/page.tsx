import type { Metadata } from 'next';
import { EmailsClient } from './emails-client';

export const metadata: Metadata = { title: 'Email previews' };

export default function EmailsPage() {
  return <EmailsClient />;
}
