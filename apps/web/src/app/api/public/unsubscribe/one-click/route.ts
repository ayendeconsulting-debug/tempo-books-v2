import { NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.API_URL || 'http://127.0.0.1:3005';

/**
 * Phase 40.9 — RFC 8058 one-click unsubscribe. Mail clients POST here
 * (List-Unsubscribe-Post: List-Unsubscribe=One-Click). Takes effect at once.
 */
export async function POST(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token') ?? '';
  const c = req.nextUrl.searchParams.get('c') ?? '';
  try {
    const res = await fetch(`${API_URL}/unsubscribe/one-click?token=${encodeURIComponent(token)}&c=${encodeURIComponent(c)}`, { method: 'POST' });
    return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Failed to unsubscribe' }, { status: 500 });
  }
}

/** A person who opens the link in a browser lands on the preferences page. */
export function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token') ?? '';
  return NextResponse.redirect(new URL(`/unsubscribe?token=${encodeURIComponent(token)}`, req.url));
}
