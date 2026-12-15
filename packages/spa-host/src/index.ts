/**
 * @workers/spa-host: the SPA-host worker. Proxies `/api/*` to the api-gateway with trust headers,
 * and serves the SPA from the `ASSETS` binding with an index.html fallback.
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { spaSecurityHeaders, type SpaSecurityHeaderOptions } from './security-headers.js';
import { secureHeaders } from 'hono/secure-headers';
import {
  tracingMiddleware,
  loggingMiddleware,
  maintenanceGate,
  type TracingVariables,
  type LoggingVariables,
} from '@workers/shared';

export {
  spaCsp,
  spaSecurityHeaders,
  SPA_SCRIPT_SRC,
  SPA_ENFORCE_CSP,
  type SpaSecurityHeaderOptions,
} from './security-headers.js';

export type CORSOptions = NonNullable<Parameters<typeof cors>[0]>;

export interface SpaHostEnv {
  API_GATEWAY: Fetcher;
  ASSETS: Fetcher;
  ENVIRONMENT?: string;
}

export type SpaHostVariables = TracingVariables & LoggingVariables;

export interface ProxyHeaderContext<E extends SpaHostEnv> {
  url: URL;
  env: E;
  headers: Headers;
  request: Request;
}

/** Mutates the proxy headers before the gateway fetch; strategies strip client values first. */
export type ProxyHeaderStrategy<E extends SpaHostEnv> = (ctx: ProxyHeaderContext<E>) => void;

/** The default strategy: strips every proxy-trust header, including `X-Tenant-*`. */
export function stripAllProxyHeaders<E extends SpaHostEnv>(ctx: ProxyHeaderContext<E>): void {
  ctx.headers.delete('X-Forwarded-Host');
  ctx.headers.delete('X-Forwarded-Proto');
  ctx.headers.delete('X-Tenant-Slug');
  ctx.headers.delete('X-Tenant-Override');
}

/** Stamps `X-Forwarded-Host` and `Proto` with this worker's own host, for per-origin auth. */
export function forwardedHostStrategy<E extends SpaHostEnv>(): ProxyHeaderStrategy<E> {
  return (ctx) => {
    stripAllProxyHeaders(ctx);
    ctx.headers.set('X-Forwarded-Host', ctx.url.host);
    ctx.headers.set('X-Forwarded-Proto', ctx.url.protocol.replace(':', ''));
  };
}

export interface SpaHostMaintenance<E extends SpaHostEnv> {
  getKv: (env: E) => KVNamespace | undefined;
  kvKey?: string;
  allowExactPaths?: readonly string[];
  /**
   * Path prefixes never gated, for a published API. The gate sits ahead of `/api`, so a flip
   * would
   * otherwise answer third-party clients with an HTML 503.
   */
  allowPrefixes?: readonly string[];
  html?: string;
  retryAfterSeconds?: number;
}

export interface CreateSpaHostConfig<E extends SpaHostEnv> {
  /** Per-origin security-header tuning; omitted means report-only CSP. */
  securityHeaders?: SpaSecurityHeaderOptions;
  workerId: string;
  loggingSkipPaths?: string[];
  /** Path prefixes never logged, as no request under them may leave a line. */
  loggingSkipPrefixes?: string[];
  gatewayHost?: string;
  headerStrategy?: ProxyHeaderStrategy<E>;
  maintenance?: SpaHostMaintenance<E>;
  cors?: CORSOptions;
}

/** A minimal, dependency-free maintenance page. Clients may override the copy. */
export function renderMaintenanceHtml(opts?: { title?: string; message?: string }): string {
  const title = opts?.title ?? 'Down for maintenance';
  const message =
    opts?.message ?? 'The service is temporarily down for maintenance. Please try again later.';
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #0b0b0c; color: #e8e8ea;
        display: grid; place-items: center; min-height: 100vh; margin: 0; }
      main { max-width: 32rem; padding: 2rem; text-align: center; }
      h1 { font-size: 1.5rem; margin: 0 0 0.75rem; }
      p { opacity: 0.8; line-height: 1.5; }
    </style>
  </head>
  <body>
    <main>
      <h1>${title}</h1>
      <p>${message}</p>
    </main>
  </body>
</html>`;
}

async function proxyToGateway<E extends SpaHostEnv>(
  req: Request,
  env: E,
  gatewayHost: string,
  headerStrategy: ProxyHeaderStrategy<E>
): Promise<Response> {
  const url = new URL(req.url);
  const pathWithoutApiPrefix = url.pathname.replace(/^\/api/, '') || '/';
  const gatewayUrl = `https://${gatewayHost}${pathWithoutApiPrefix}${url.search}`;

  const headers = new Headers();
  req.headers.forEach((value, key) => headers.set(key, value));
  headerStrategy({ url, env, headers, request: req });

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const body = hasBody ? await req.arrayBuffer() : null;

  // redirect: 'manual' — OAuth 302s must reach the browser.
  const request = new Request(gatewayUrl, {
    method: req.method,
    headers,
    body,
    redirect: 'manual',
  });
  const response = await env.API_GATEWAY.fetch(request);

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/**
 * Builds the SPA-host Hono app. Middleware order is load-bearing:
 * tracing → secureHeaders → [maintenance] → [cors] → logging → /api → SPA fallback.
 */
export function createSpaHost<E extends SpaHostEnv = SpaHostEnv>(
  config: CreateSpaHostConfig<E>
): Hono<{ Bindings: E; Variables: SpaHostVariables }> {
  const app = new Hono<{ Bindings: E; Variables: SpaHostVariables }>();
  const headerStrategy = config.headerStrategy ?? stripAllProxyHeaders;
  const gatewayHost = config.gatewayHost ?? 'api-gateway';

  app.use('*', tracingMiddleware());

  // Registered before secureHeaders(), so this policy wins: Hono runs the first registration last
  // on the way out. scripts/gen/gen-spa-headers.mjs writes the same record to _headers.
  const securityHeaders = spaSecurityHeaders(config.securityHeaders);
  app.use('*', async (c, next) => {
    await next();
    for (const [name, value] of Object.entries(securityHeaders)) {
      // A browser enforces every CSP it is sent, so a proxied response's own only narrows this one.
      const own = name.startsWith('Content-Security-Policy') ? c.res.headers.get(name) : null;
      c.header(name, value, { append: own !== null && own !== value });
    }
  });
  app.use('*', secureHeaders());

  if (config.maintenance) {
    const m = config.maintenance;
    app.use(
      '*',
      maintenanceGate<E>({
        allowExactPaths: m.allowExactPaths ?? ['/api/health'],
        allowPrefixes: m.allowPrefixes,
        getKv: m.getKv,
        kvKey: m.kvKey,
        respond: (c) =>
          c.html(m.html ?? renderMaintenanceHtml(), 503, {
            'Retry-After': String(m.retryAfterSeconds ?? 3600),
          }),
      })
    );
  }

  if (config.cors) {
    app.use('*', cors(config.cors));
  }

  app.use(
    '*',
    loggingMiddleware({
      workerId: config.workerId,
      skipPaths: config.loggingSkipPaths ?? [],
      skipPrefixes: config.loggingSkipPrefixes ?? [],
    })
  );

  // Proxy /api (exact, so /api health checks work) and /api/*.
  app.all('/api', (c) => proxyToGateway(c.req.raw, c.env, gatewayHost, headerStrategy));
  app.all('/api/*', (c) => proxyToGateway(c.req.raw, c.env, gatewayHost, headerStrategy));

  app.get('*', async (c) => {
    const response = await c.env.ASSETS.fetch(c.req.raw);
    if (response.status === 404) {
      const indexResponse = await c.env.ASSETS.fetch(new Request(new URL('/', c.req.url)));
      return new Response(indexResponse.body, indexResponse);
    }
    return new Response(response.body, response);
  });

  return app;
}
