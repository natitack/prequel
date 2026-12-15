import { apiReference } from '@scalar/hono-api-reference';
import type { MiddlewareHandler } from 'hono';
import { DEFAULT_OPENAPI_CONFIG } from './openapi-spec.js';

export interface ScalarUiConfig {
  specPath?: string;
  docsPath?: string;
  theme?:
    | 'alternate'
    | 'default'
    | 'moon'
    | 'purple'
    | 'solarized'
    | 'bluePlanet'
    | 'saturn'
    | 'kepler'
    | 'mars'
    | 'deepSpace'
    | 'none';
  pageTitle?: string;
}

/**
 * Pinned to the build matching `@scalar/hono-api-reference`: unpinned, jsDelivr serves the newest.
 * SRI is unavailable, since `apiReference` writes the script tag itself.
 */
export const SCALAR_API_REFERENCE_CDN = 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.72.4';

export const DEFAULT_SCALAR_CONFIG = {
  docsPath: '/docs',
  theme: 'saturn' as const,
} as const;

interface GetRouteCapable {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get: (path: string, handler: MiddlewareHandler<any>) => void;
}

/** Serves an interactive Scalar page at `docsPath`, reading the spec at `specPath`. */
export function registerScalarUI(app: GetRouteCapable, config: ScalarUiConfig = {}): void {
  const specPath = config.specPath ?? DEFAULT_OPENAPI_CONFIG.specPath;
  const docsPath = config.docsPath ?? DEFAULT_SCALAR_CONFIG.docsPath;
  const theme = config.theme ?? DEFAULT_SCALAR_CONFIG.theme;

  app.get(
    docsPath,
    apiReference({
      url: specPath,
      theme,
      cdn: SCALAR_API_REFERENCE_CDN,
      ...(config.pageTitle && { pageTitle: config.pageTitle }),
    })
  );
}
