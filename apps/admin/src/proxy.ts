import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

/**
 * Phase 40.7 — admin console gate. Everything needs a signed-in Clerk user
 * with platform_role "admin" whose session passed two-step verification.
 * There is no sign-up page.
 */
const isPublic = createRouteMatcher(['/sign-in(.*)', '/not-authorized', '/robots.txt', '/icon.svg']);
const isTwoStepPage = createRouteMatcher(['/two-step(.*)']);
const isApi = createRouteMatcher(['/api/(.*)']);

export default clerkMiddleware(async (auth, req) => {
  if (isPublic(req)) return NextResponse.next();

  const { userId, sessionClaims, redirectToSignIn } = await auth();
  if (!userId) {
    if (isApi(req)) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    return redirectToSignIn({ returnBackUrl: req.url });
  }

  const claims = (sessionClaims ?? {}) as Record<string, unknown>;
  if (claims.platform_role !== 'admin') {
    if (isApi(req)) return NextResponse.json({ message: 'Admin access required' }, { status: 403 });
    return NextResponse.redirect(new URL('/not-authorized', req.url));
  }

  // "fva": minutes since first / second factor; -1 = no second factor yet.
  const fva = Array.isArray(claims.fva) ? (claims.fva as number[]) : null;
  const noSecondFactor = !!fva && fva[1] === -1;
  if (noSecondFactor && !isTwoStepPage(req)) {
    if (isApi(req)) return NextResponse.json({ message: 'Two-step verification required', error: 'TwoFactorRequired' }, { status: 403 });
    return NextResponse.redirect(new URL('/two-step', req.url));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    '/((?!_next|[^?]*\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
