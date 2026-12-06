import type { Metadata } from 'next';
import { SignIn } from '@clerk/nextjs';
import { AuthFrame } from '@/components/auth-frame';

export const metadata: Metadata = { title: 'Sign in' };

/** Admin sign-in. No sign-up: admin access is granted in Clerk only. */
export default function SignInPage() {
  return (
    <AuthFrame title="Sign in to the admin console" subtitle="Tempo staff only. Two-step verification is required.">
      <SignIn
        routing="path"
        path="/sign-in"
        forceRedirectUrl="/"
        appearance={{
          elements: {
            rootBox: 'w-full!',
            cardBox: 'w-full! max-w-none! shadow-none! border-0! rounded-none! bg-transparent!',
            card: 'shadow-none! border-0! bg-transparent! p-0! gap-6!',
            logoBox: 'hidden!',
            header: 'hidden!',
            footer: 'bg-transparent! bg-none!',
            footerAction: 'hidden!',
          },
          variables: { colorPrimary: '#0E5E6F', fontFamily: 'var(--font-inter), Inter, sans-serif', borderRadius: '8px' }, // style-check-ignore: Clerk needs a literal (= --primary)
        }}
      />
    </AuthFrame>
  );
}
