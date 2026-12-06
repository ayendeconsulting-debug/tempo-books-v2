import { redirect } from 'next/navigation';

/** Phase 40.8: personal rules are part of Sorting rules now. */
export default function PersonalRulesPage() {
  redirect('/rules');
}
