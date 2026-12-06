import { NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.API_URL || 'http://localhost:3005';

/**
 * POST /api/public/partners/apply
 * Public. Forwards the partner application to the API (which rate-limits and checks it).
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const res = await fetch(API_URL + '/public/partners/apply', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': request.headers.get('x-forwarded-for') ?? '',
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ message: 'Service unavailable. Please try again.' }, { status: 503 });
  }
}
