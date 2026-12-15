import { cloudflareTest } from '@cloudflare/vitest-plugin';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: './worker/index.ts',
      miniflare: {
        compatibilityDate: '2026-06-01',
        bindings: {
          WORKER_ID: 'notes-app-worker',
          ENVIRONMENT: 'local',
        },
        serviceBindings: {
          // Paths arrive without /api: the proxy strips it.
          API_GATEWAY(request: Request): Response {
            const url = new URL(request.url);

            if (url.pathname === '/') {
              return Response.json({ service: 'api-gateway-worker', version: '1.0.0' });
            }

            if (url.pathname === '/health') {
              return Response.json({
                status: 'healthy',
                workerId: 'api-gateway-worker',
                timestamp: new Date().toISOString(),
              });
            }

            // Echoes the headers, so a test sees the `X-Forwarded-Host` the proxy stamps.
            if (url.pathname === '/test-echo-headers') {
              const reqHeaders: Record<string, string> = {};
              request.headers.forEach((value, key) => {
                reqHeaders[key] = value;
              });
              return Response.json({ headers: reqHeaders });
            }

            // Auth flows rely on a 302 passing through untouched.
            if (url.pathname === '/test-redirect') {
              return new Response(null, {
                status: 302,
                headers: { Location: 'https://accounts.google.com/consent' },
              });
            }

            return Response.json({ message: 'API Gateway Worker', path: url.pathname });
          },
          ASSETS(request: Request): Response {
            const url = new URL(request.url);
            if (url.pathname === '/') {
              return new Response('<!DOCTYPE html><html><body>NOTES SPA</body></html>', {
                status: 200,
                headers: { 'Content-Type': 'text/html' },
              });
            }
            return new Response('Not found', { status: 404 });
          },
        },
      },
    }),
  ],

  test: {
    maxWorkers: 1,
    testTimeout: 15000,
    hookTimeout: 15000,
    include: ['test/proxy.test.ts'],

    // The shim declares no code to count; `@workers/spa-host`'s suite holds the proxy's floor.
    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'json', 'html'],
      include: ['worker/**/*.ts'],
    },
  },
});
