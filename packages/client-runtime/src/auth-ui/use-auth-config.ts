/**
 * `useAuthConfig` fetches the gateway's `GET /api/auth/config` descriptor once per page load and
 * shares it. It is fail-soft and mirrors `useConfig`, so a new app needs no config prop.
 */

import { useEffect, useState } from 'react';
import type { AuthConfigDescriptor } from './types.js';

const AUTH_CONFIG_URL = '/api/auth/config';

let configPromise: Promise<AuthConfigDescriptor> | null = null;

async function fetchAuthConfig(): Promise<AuthConfigDescriptor> {
  const res = await fetch(AUTH_CONFIG_URL);
  if (!res.ok) throw new Error(`auth config request failed: ${res.status}`);
  return (await res.json()) as AuthConfigDescriptor;
}

function loadAuthConfig(): Promise<AuthConfigDescriptor> {
  if (!configPromise) configPromise = fetchAuthConfig();
  return configPromise;
}

/** Reset the module-level cache. Test-only. */
export function resetAuthConfigCache(): void {
  configPromise = null;
}

export interface UseAuthConfigResult {
  data: AuthConfigDescriptor | null;
  error: Error | null;
  loading: boolean;
}

/**
 * Fetch the auth descriptor once and subscribe. Fail-soft: on error `data`
 * stays null and callers fall back to a conservative default.
 */
export function useAuthConfig(): UseAuthConfigResult {
  const [state, setState] = useState<UseAuthConfigResult>({
    data: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    let active = true;
    loadAuthConfig()
      .then((data) => {
        if (active) setState({ data, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (active) {
          setState({
            data: null,
            error: err instanceof Error ? err : new Error(String(err)),
            loading: false,
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return state;
}
