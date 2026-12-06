'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** Error from the Tempo API, with its HTTP status. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body?: unknown) {
    super(message);
  }
}

/** Browser-side call through /api/tempo (the console's API pass-through). */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/tempo/${path.replace(/^\//, '')}`, {
    method: init.method ?? 'GET',
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join(', ') : data?.message ?? `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, data);
  }
  return data as T;
}

export const apiPost = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body });
export const apiPatch = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: 'PATCH', body });
export const apiDelete = <T = unknown>(path: string) => api<T>(path, { method: 'DELETE' });

export interface Query<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => Promise<void>;
  setData: (fn: (d: T | null) => T | null) => void;
}

/** Load a GET endpoint; reloads whenever the path changes. Pass null to skip. */
export function useApi<T>(path: string | null): Query<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path);
  const seq = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const d = await api<T>(path);
      if (id === seq.current) setDataState(d);
    } catch (e) {
      if (id === seq.current) setError(e instanceof Error ? e.message : 'Could not load');
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on path change
    void reload();
  }, [reload]);

  const setData = useCallback((fn: (d: T | null) => T | null) => setDataState((d) => fn(d)), []);
  return { data, error, loading, reload, setData };
}

/** Build "path?a=1&b=2", leaving out empty values. */
export function withQuery(path: string, params: Record<string, string | number | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  const s = sp.toString();
  return s ? `${path}?${s}` : path;
}
