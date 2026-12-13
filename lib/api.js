import { headers } from 'next/headers';

const internalBase = () =>
  process.env.INTERNAL_BASE_URL || `http://127.0.0.1:${process.env.PORT || 8088}`;

/**
 * Calls one of the Express JSON endpoints from a server component, forwarding
 * the incoming cookie header so the guard resolves the same user / share grant.
 */
export async function apiFetch(path) {
  const requestHeaders = await headers();
  const forwardedHost = requestHeaders.get('x-forwarded-host') || requestHeaders.get('host');
  const forwardedProto = requestHeaders.get('x-forwarded-proto') || 'http';
  const forwarded = {};
  // Keep generated absolute links on the host the browser used, not on the
  // loopback address this server component calls.
  if (forwardedHost) forwarded['x-forwarded-host'] = forwardedHost;
  if (forwardedProto) forwarded['x-forwarded-proto'] = forwardedProto;

  return fetch(`${internalBase()}${path}`, {
    headers: {
      cookie: requestHeaders.get('cookie') || '',
      accept: 'application/json',
      ...forwarded,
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
