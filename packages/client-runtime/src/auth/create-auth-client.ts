/**
 * Better Auth client factory shared by every SPA: cookie sessions, passkey and magic link, the
 * `/api/auth` base path, and credentialed fetch with the CSRF header.
 */

import { createAuthClient } from 'better-auth/react';
import { passkeyClient } from '@better-auth/passkey/client';
import { magicLinkClient } from 'better-auth/client/plugins';
import { withTimeout } from '../api/timeout.js';

/**
 * Shared options. `baseURL` is omitted, since the SDK detects the origin from `window.location`.
 * Each auth request has a signal bound, so a stalled session request cannot hold the spinner.
 */
const AUTH_TIMEOUT_MS = 15_000;

const SHARED_OPTIONS = {
  basePath: '/api/auth',
  fetchOptions: {
    credentials: 'include' as const,
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
    onRequest: <T extends { signal?: AbortSignal | null }>(context: T): T => ({
      ...context,
      signal: withTimeout(context.signal, AUTH_TIMEOUT_MS),
    }),
  },
};

function createClient() {
  return createAuthClient({
    ...SHARED_OPTIONS,
    plugins: [passkeyClient(), magicLinkClient()],
  });
}

export type AppAuthClient = ReturnType<typeof createClient>;

export function createAppAuthClient(): AppAuthClient {
  return createClient();
}
