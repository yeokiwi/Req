import type { UserDto } from '@req/shared';

let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

async function rawFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  if (init.body && typeof init.body === 'string') headers.set('content-type', 'application/json');
  return fetch(path, { ...init, headers, credentials: 'include' });
}

/** Fetch with one transparent retry after refreshing an expired access token. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await rawFetch(path, init);
  if (res.status === 401 && !path.startsWith('/api/v1/auth/')) {
    const refreshed = await tryRefresh();
    if (refreshed) res = await rawFetch(path, init);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string; details?: unknown };
    } | null;
    throw new ApiRequestError(
      res.status,
      body?.error?.code ?? 'ERROR',
      body?.error?.message ?? `Request failed (${res.status})`,
      body?.error?.details,
    );
  }
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) return (await res.json()) as T;
  return undefined as T;
}

export async function tryRefresh(): Promise<{ user: UserDto } | null> {
  const res = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' });
  if (!res.ok) {
    setAccessToken(null);
    return null;
  }
  const data = (await res.json()) as { user: UserDto; accessToken: string };
  setAccessToken(data.accessToken);
  return { user: data.user };
}
