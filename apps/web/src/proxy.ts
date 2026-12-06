import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.API_URL || 'http://localhost:3005';

/**
 * Public routes - no authentication required.
 * Everything else is protected by Clerk.
 */
const isPublicRoute = createRouteMatcher([
  '/',
  '/pricing',
  '/privacy',
  '/account-deletion',
  '/terms',
  '/terms-of-use',
  '/cookies',
  '/about',
  '/faq',
  '/features',
  '/who-its-for',
  '/legal/update',
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/select-org',
  '/unsubscribe(.*)',
  '/partner-dashboard(.*)',
  '/partners(.*)',
  '/api/public/partners(.*)',
  '/api/public/leads',
  '/api/public/unsubscribe(.*)',
]);

// ── Middleware ────────────────────────────────────────────────────────────────

export default clerkMiddleware(async (auth, request: NextRequest) => {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-pathname', request.nextUrl.pathname);

  if (!isPublicRoute(request)) {
    await auth.protect();
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  // ── Phase 26: Referral cookie handling ─────────────────────────────────────
  // When a user visits /sign-up?ref={code} and has no existing tempo_ref cookie,
  // set the cookie (first-touch attribution, FR-30) and log a click event.
  // Link prefetches also pass through here; only a real visit may set cookies.
  const isPrefetch =
    request.headers.has('next-router-prefetch') ||
    request.headers.get('purpose') === 'prefetch' ||
    (request.headers.get('sec-purpose') ?? '').includes('prefetch');

  if (request.nextUrl.pathname.startsWith('/sign-up') && !isPrefetch) {
    // Phase 40.5: remember the plan picked on the marketing site so the
    // onboarding wizard can preselect it (readable client-side on purpose).
    const planIntent = request.nextUrl.searchParams.get('plan');
    if (planIntent && ['basic', 'pro', 'business'].includes(planIntent)) {
      response.cookies.set('tempo_plan_intent', planIntent, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 30 * 24 * 60 * 60,
        path: '/',
      });
    }
    const refCode = request.nextUrl.searchParams.get('ref');
    const existingRef = request.cookies.get('tempo_ref');
    if (refCode && !existingRef) {
      response.cookies.set('tempo_ref', refCode, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 90 * 24 * 60 * 60, // 90 days
        path: '/',
      });
      // NFR-3: Non-blocking click tracking — fire and forget
      fetch(`${API_URL}/referrals/track-click`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referral_code: refCode }),
      }).catch(() => {});
    }
  }

  return response;
});

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
