import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';

const API_URL = process.env.API_URL || 'http://localhost:3005';

async function getHeaders(request: NextRequest) {
  const { getToken } = await auth();
  const token = await getToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function POST(request: NextRequest) {
  const headers = await getHeaders(request);
  const res = await fetch(`${API_URL}/personal/rules/run`, {
    method: 'POST', headers, body: '{}', cache: 'no-store',
  });
  const data = await res.json();
  return NextResponse.json(data, { status: res.status });
}
