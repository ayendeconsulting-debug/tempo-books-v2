import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';

const API_URL = process.env.API_URL || 'http://localhost:3005';

/** Only admin endpoints may be reached through the console. */
const ALLOWED = [/^admin\//, /^referrals\/(partners|events|commissions)(\/|$)/];

/**
 * Phase 40.7 — one pass-through to the Tempo API for every admin screen.
 * Adds the signed-in admin's Clerk token; the API checks AdminGuard,
 * two-step verification and writes the admin audit log.
 */
async function forward(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const target = path.map(encodeURIComponent).join('/');
  if (!ALLOWED.some((r) => r.test(target)) || path.some((p) => p === '..' || p === '.')) {
    return NextResponse.json({ message: 'Not found' }, { status: 404 });
  }

  const { getToken } = await auth();
  const token = await getToken();
  if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

  const method = req.method.toUpperCase();
  const hasBody = !['GET', 'HEAD'].includes(method);
  const body = hasBody ? await req.text() : undefined;

  let res: Response;
  try {
    res = await fetch(`${API_URL}/${target}${req.nextUrl.search}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(hasBody ? { 'Content-Type': req.headers.get('content-type') ?? 'application/json' } : {}),
        'X-Forwarded-For': req.headers.get('x-forwarded-for') ?? '',
      },
      body: body && body.length ? body : hasBody ? '{}' : undefined,
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json({ message: 'The Tempo API is not reachable.' }, { status: 502 });
  }

  const text = await res.text();
  return new NextResponse(text.length ? text : null, {
    status: res.status,
    headers: { 'Content-Type': res.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store' },
  });
}

export const GET = forward;
export const POST = forward;
export const PATCH = forward;
export const PUT = forward;
export const DELETE = forward;
