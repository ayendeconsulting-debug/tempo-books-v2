import type { Metadata } from 'next';
import { SignOutButton } from '@clerk/nextjs';
import { ShieldX } from 'lucide-react';
import { AuthFrame } from '@/components/auth-frame';

export const metadata: Metadata = { title: 'No access' };

export default function NotAuthorizedPage() {
  return (
    <AuthFrame title="This account can't use the admin console" subtitle="The admin console is for Tempo platform admins. Your Tempo Books account is unchanged.">
      <div className="flex flex-col items-center gap-5 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-danger-light text-danger"><ShieldX className="h-6 w-6" /></span>
        <p className="text-sm text-muted-foreground">If you should have access, ask a Tempo admin to grant it, then sign in again.</p>
        <SignOutButton redirectUrl="/sign-in">
          <button type="button" className="h-10 rounded-lg border border-input bg-card px-4 text-sm font-medium text-foreground hover:bg-accent">Sign out</button>
        </SignOutButton>
      </div>
    </AuthFrame>
  );
}
