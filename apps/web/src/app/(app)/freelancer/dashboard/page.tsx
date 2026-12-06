import { redirect } from 'next/navigation';

/** Phase 40.5c: one Home page for every plan. */
export default function OldDashboard() {
  redirect('/dashboard');
}
