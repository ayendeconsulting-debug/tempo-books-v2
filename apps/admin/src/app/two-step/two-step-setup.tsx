'use client';

import { UserProfile, SignOutButton } from '@clerk/nextjs';

export function TwoStepSetup() {
  return (
    <div className="flex flex-col gap-5">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Open <span className="font-medium text-foreground">Security</span> below and add an authenticator app under two-step verification.</li>
        <li>Save the backup codes somewhere safe.</li>
        <li>Sign out, then sign in again with your code.</li>
      </ol>
      <div className="overflow-hidden rounded-xl border border-border">
        <UserProfile routing="hash" appearance={{ elements: { rootBox: 'w-full!', cardBox: 'w-full! max-w-none! shadow-none! border border-border!', navbar: 'hidden! md:flex!' } }} />
      </div>
      <SignOutButton redirectUrl="/sign-in">
        <button type="button" className="h-10 self-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover">I&apos;ve turned it on: sign in again</button>
      </SignOutButton>
    </div>
  );
}
