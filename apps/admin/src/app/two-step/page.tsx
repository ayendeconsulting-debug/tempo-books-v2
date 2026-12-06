import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@clerk/nextjs/server';
import { SignOutButton } from '@clerk/nextjs';
import { KeyRound } from 'lucide-react';
import { AuthFrame } from '@/components/auth-frame';
import { TwoStepSetup } from './two-step-setup';

export const metadata: Metadata = { title: 'Two-step verification' };

/**
 * Phase 40.7 — admins must use two-step verification. If the account has
 * none, set it up here (Clerk security settings); if it has one but this
 * session skipped it, sign in again.
 */
export default async function TwoStepPage() {
  const user = await currentUser();
  if (!user) redirect('/sign-in');

  if (user.twoFactorEnabled) {
    return (
      <AuthFrame title="Sign in again to continue" subtitle="Two-step verification is on for your account, but this session was started before it was used.">
        <div className="flex flex-col items-center gap-5 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-light text-primary"><KeyRound className="h-6 w-6" /></span>
          <SignOutButton redirectUrl="/sign-in">
            <button type="button" className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover">Sign out and sign in again</button>
          </SignOutButton>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame wide title="Turn on two-step verification" subtitle="Add an authenticator app to your account. You'll enter a code from it each time you sign in to the admin console.">
      <TwoStepSetup />
    </AuthFrame>
  );
}
