/**
 * App-config and feature-flag hooks. The gateway's `GET /config` returns the client-safe runtime
 * config: the Web Analytics token and `exposeToClient` flags. It is provider-free, so it can run
 * above the QueryClientProvider, and the hooks share one fetch per page load.
 */

import { useEffect, useState } from 'react';

export interface AppConfig {
  /** Cloudflare Web Analytics beacon token, or null when unconfigured. */
  webAnalyticsToken: string | null;
  flags: Record<string, boolean>;
}

export interface UseConfigResult {
  data: AppConfig | null;
  error: Error | null;
  loading: boolean;
}

const CONFIG_URL = '/api/config';

let configPromise: Promise<AppConfig> | null = null;

async function fetchConfig(): Promise<AppConfig> {
  const res = await fetch(CONFIG_URL);
  if (!res.ok) throw new Error(`config request failed: ${res.status}`);
  const body = (await res.json()) as Partial<AppConfig>;
  return {
    webAnalyticsToken: body.webAnalyticsToken ?? null,
    flags: body.flags ?? {},
  };
}

function loadConfig(): Promise<AppConfig> {
  if (!configPromise) configPromise = fetchConfig();
  return configPromise;
}

export function resetAppConfigCache(): void {
  configPromise = null;
}

/** Fetches the app config once and subscribes. Fail-soft: `data` stays null, so callers degrade. */
export function useConfig(): UseConfigResult {
  const [state, setState] = useState<UseConfigResult>({
    data: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    let active = true;
    loadConfig()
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

export function useFlags(): Record<string, boolean> {
  return useConfig().data?.flags ?? {};
}

/** Whether a feature flag is ON. False while loading, so a gated feature stays hidden. */
export function useFlag(key: string): boolean {
  return useFlags()[key] ?? false;
}
