import { redirect } from 'next/navigation';
import { currentUser } from '@clerk/nextjs/server';
import { AdminShell } from '@/components/admin-shell';

/**
 * Phase 40.7 — every console page: signed in, platform_role "admin", and
 * two-step verification turned on for the account (the proxy also checks
 * that this session used it).
 */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect('/sign-in');
  if ((user.publicMetadata as Record<string, unknown>)?.platform_role !== 'admin') redirect('/not-authorized');
  if (!user.twoFactorEnabled && (process.env.ADMIN_REQUIRE_2FA ?? 'true').toLowerCase() !== 'false') redirect('/two-step');
  return <AdminShell>{children}</AdminShell>;
}
