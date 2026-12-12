import { headers } from 'next/headers';

const internalBase = () =>
  process.env.INTERNAL_BASE_URL || `http://127.0.0.1:${process.env.PORT || 8088}`;

/**
 * Calls one of the Express JSON endpoints from a server component, forwarding
 * the incoming cookie header so the guard resolves the same user / share grant.
 */
export async function apiFetch(path) {
  const requestHeaders = await headers();
  return fetch(`${internalBase()}${path}`, {
    headers: {
      cookie: requestHeaders.get('cookie') || '',
      accept: 'application/json',
    },
    cache: 'no-store',
  });
}

export async function apiJson(path, fallback = null) {
  try {
    const response = await apiFetch(path);
    if (!response.ok) return fallback;
    return await response.json();
  } catch {
    return fallback;
  }
}
