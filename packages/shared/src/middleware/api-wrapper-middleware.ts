/** Standard CORS and service-auth middleware for API wrapper workers. */

import type { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { ServiceAuthEnv } from '../types/auth.js';
import { requireServiceAuth, type ServiceAuthVariables } from './service-auth.js';
import type { DebugAuthVariables } from './debug-auth.js';
import { IDENTITY_SIGNATURE_HEADER } from '../utils/identity-signing.js';

/** Variables the API wrapper stack reads: service auth, plus optional debug auth. */
type ApiWrapperVariables = ServiceAuthVariables & Partial<DebugAuthVariables>;

export const AUTH_HEADERS = [
  'Content-Type',
  'X-Gateway-Secret',
  'X-Gateway-Worker-Id',
  'X-User-Context',
  IDENTITY_SIGNATURE_HEADER,
];

const DOCS_PATHS = ['/docs', '/openapi.json'];

export interface ApiWrapperMiddlewareOptions {
  /** Paths that don't require authentication (default: ['/', '/status']) */
  publicPaths?: string[];
  /** CORS origin (default: '*') */
  corsOrigin?: string | string[];
  /** Allowed HTTP methods (default: ['GET', 'OPTIONS']) */
  corsMethods?: string[];
  additionalHeaders?: string[];
  /** Expose /docs and /openapi.json without auth in non-production (default: true) */
  exposeDocsInNonProduction?: boolean;
}

const DEFAULT_OPTIONS: Required<ApiWrapperMiddlewareOptions> = {
  publicPaths: ['/', '/status'],
  corsOrigin: '*',
  corsMethods: ['GET', 'OPTIONS'],
  additionalHeaders: [],
  exposeDocsInNonProduction: true,
};

/** Applies CORS, then service auth that skips public, docs and debug-mode requests. */
export function applyApiWrapperMiddleware<E extends ServiceAuthEnv>(
  app: Hono<{ Bindings: E; Variables: ApiWrapperVariables }>,
  options?: ApiWrapperMiddlewareOptions
): void {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  const allowHeaders = [...AUTH_HEADERS, ...opts.additionalHeaders];

  app.use(
    '*',
    cors({
      origin: opts.corsOrigin,
      allowMethods: opts.corsMethods,
      allowHeaders,
    })
  );

  app.use('*', async (c, next) => {
    if (opts.publicPaths.includes(c.req.path)) {
      return next();
    }

    if (
      opts.exposeDocsInNonProduction &&
      DOCS_PATHS.includes(c.req.path) &&
      (c.env as { ENVIRONMENT?: string }).ENVIRONMENT !== 'production'
    ) {
      return next();
    }

    // `isDebugMode` comes from `debugAuth`, set only for a valid `X-Debug-Token` header.
    if (c.get('isDebugMode') === true) {
      return next();
    }

    return requireServiceAuth<E>()(c, next);
  });
}

/** Matches each pattern exactly, or as a prefix when it ends in `/*`. */
export function createPathMatcher(patterns: string[]): (path: string) => boolean {
  const matchers = patterns.map((pattern) => {
    if (pattern.endsWith('/*')) {
      const prefix = pattern.slice(0, -2);
      return (path: string) => path === prefix || path.startsWith(prefix + '/');
    }
    return (path: string) => path === pattern;
  });

  return (path: string) => matchers.some((match) => match(path));
}

/** Like `applyApiWrapperMiddleware`, with `/*` wildcards in `publicPaths`. */
export function applyApiWrapperMiddlewareWithPatterns<E extends ServiceAuthEnv>(
  app: Hono<{ Bindings: E; Variables: ApiWrapperVariables }>,
  options?: ApiWrapperMiddlewareOptions
): void {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const isPublicPath = createPathMatcher(opts.publicPaths);

  const allowHeaders = [...AUTH_HEADERS, ...opts.additionalHeaders];

  app.use(
    '*',
    cors({
      origin: opts.corsOrigin,
      allowMethods: opts.corsMethods,
      allowHeaders,
    })
  );

  app.use('*', async (c, next) => {
    if (isPublicPath(c.req.path)) {
      return next();
    }

    if (
      opts.exposeDocsInNonProduction &&
      DOCS_PATHS.includes(c.req.path) &&
      (c.env as { ENVIRONMENT?: string }).ENVIRONMENT !== 'production'
    ) {
      return next();
    }

    if (c.get('isDebugMode') === true) {
      return next();
    }

    return requireServiceAuth<E>()(c, next);
  });
}
