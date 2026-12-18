import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import {
  tracingMiddleware,
  loggingMiddleware,
  debugAuth,
  envValidator,
  maintenanceGate,
  flagsMiddleware,
} from '@workers/shared';
import { PRODUCTS } from '@workers/product-manifest';
import { csrfProtection } from './middleware/csrf.js';
import { createRateLimiter } from './middleware/rate-limiter.js';
import type { Env, AppVariables } from './env.js';
import { gatewayEnvSchema } from './env-schema.js';

import { productContext, productOf } from './middleware/product.js';
import { requireRouteGroup } from './middleware/route-group.js';
import {
  isPublicCorsPath,
  maintenanceExemptPrefixes,
  publicApiCors,
  publishedApiLimiter,
  publishedApisOf,
} from './middleware/published-api.js';
import { gatewayErrorHandler } from './errors.js';

import { createAuthRoutes, isTestLoginEnabled } from './routes/auth.js';
import preferencesRoutes from './routes/preferences.js';
import debugRoutes from './routes/debug.js';
import clientErrorRoutes from './routes/client-errors.js';
import healthRoutes from './routes/health.js';
import notesRoutes from './routes/notes.js';
import invitationRoutes from './routes/invitations.js';

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const PUBLISHED_APIS = publishedApisOf(PRODUCTS);

// Shared with the `/auth/*` sub-app, which is its own error boundary.
app.onError(gatewayErrorHandler);

app.use('*', envValidator(gatewayEnvSchema));

app.use('*', tracingMiddleware());

app.use('*', secureHeaders());

// Before the maintenance gate, which reads the product's flag key.
app.use('*', productContext());

// Only `/health` passes: the deploy health-wait polls it through each SPA.
app.use(
  '*',
  maintenanceGate<Env>({
    allowExactPaths: ['/health'],
    // A product's published API may opt out of maintenance (`publishedApi.maintenanceExempt`).
    allowPrefixes: maintenanceExemptPrefixes(PUBLISHED_APIS),
    getKv: (env) => env.CONTROL_KV,
    kvKeyFor: (c) => productOf(c).maintenanceFlagKey,
    respond: (c) =>
      c.json(
        {
          error: 'maintenance',
          message: 'The service is temporarily down for maintenance. Please try again later.',
        },
        503,
        { 'Retry-After': '3600' }
      ),
  })
);

app.use('*', debugAuth<Env>());

app.use('*', flagsMiddleware<Env>({ getKv: (env) => env.CONTROL_KV }));

app.use(
  '*',
  loggingMiddleware({
    workerId: 'api-gateway-worker',
    skipPaths: ['/health'],
  })
);

/** Loopback hosts, trusted only when `ENVIRONMENT` is `local`. */
// A substring test would reflect `https://127.0.0.1.nip.io` as a credentialed origin.
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);
const isLoopbackHost = (hostname: string): boolean =>
  LOOPBACK_HOSTS.has(hostname) || hostname.endsWith('.localhost');

const DENY_ORIGIN = null as unknown as string;

function resolveCorsOrigin(origin: string | undefined, env: Env): string {
  if (!origin) return DENY_ORIGIN;

  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return DENY_ORIGIN;
  }
  // Compared as a normalized origin: a path, userinfo or trailing junk is not one.
  if (url.origin !== origin) return DENY_ORIGIN;

  if (env.ENVIRONMENT === 'local' && isLoopbackHost(url.hostname)) {
    return origin;
  }

  // Exact origins only: no suffix match.
  const allowed = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowed.includes(url.origin)) return origin;

  return DENY_ORIGIN;
}

app.use('*', publicApiCors(PUBLISHED_APIS));

app.use('*', (c, next) => {
  if (isPublicCorsPath(PUBLISHED_APIS, new URL(c.req.url).pathname)) return next();
  return cors({
    origin: (origin, ctx) => resolveCorsOrigin(origin, ctx.env),
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    credentials: true,
    maxAge: 600,
  })(c, next);
});

// After cors (so 404s carry its headers) and before csrf and auth (so denials do no work).
app.use('*', requireRouteGroup());

app.use('*', csrfProtection({ excludePaths: ['/auth/'] }));

// Test-login is exempt: `test/` mints a session per case from one address.
// Only where `isTestLoginEnabled` is false is test-login limited like other auth mutations.
const authMutationLimiter = createRateLimiter((env: Env) => env.RATE_LIMITER, {
  name: 'auth',
  limit: 20,
});
app.use('/auth/*', async (c, next) => {
  if (c.req.method === 'GET') return next();
  if (isTestLoginEnabled(c.env) && new URL(c.req.url).pathname.endsWith('/test-login')) {
    return next();
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return authMutationLimiter(c as any, next);
});

// Keyed by IP: the crash most worth capturing happens before sign-in.
const clientErrorLimiter = createRateLimiter((env: Env) => env.RATE_LIMITER, {
  name: 'client-errors',
  limit: 30,
  keyGenerator: (c) => c.req.header('cf-connecting-ip') ?? 'anonymous',
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
app.use('/client-errors', (c, next) => clientErrorLimiter(c as any, next));

// An abuse dampener, not a quota.
app.use('*', publishedApiLimiter<Env>(PUBLISHED_APIS));

app.get('/', (c) => {
  return c.json({
    service: 'api-gateway-worker',
    version: '1.0.0',
    description: 'Unified API gateway for the product backend services',
    endpoints: {
      auth: '/auth/*',
      authMe: 'GET /auth/me',
      preferences: '/preferences',

      notes: '/notes/*',

      invitations: '/invitations/*',

      health: '/health',
      debug: '/debug/*',
    },
  });
});

app.get('/config', async (c) => {
  return c.json({
    flags: await c.var.flags.getClientFlags(),
  });
});

let _authApp: ReturnType<typeof createAuthRoutes> | undefined;

function getAuthApp(env: Env) {
  if (!_authApp) _authApp = createAuthRoutes(env);
  return _authApp;
}

app.use('/auth/*', async (c, _next) => {
  const authApp = getAuthApp(c.env);
  return authApp.fetch(c.req.raw, c.env, c.executionCtx);
});

const routes = app
  .route('/preferences', preferencesRoutes)
  .route('/notes', notesRoutes)
  // Not under `/auth/*`, which is CSRF-exempt.
  .route('/invitations', invitationRoutes)
  .route('/client-errors', clientErrorRoutes)
  .route('/debug', debugRoutes)
  .route('/health', healthRoutes);

export { RateLimitCounter } from './rate-limit-counter.js';
export default routes;
export type AppType = typeof routes;
