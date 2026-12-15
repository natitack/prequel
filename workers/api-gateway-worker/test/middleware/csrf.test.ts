import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { csrfProtection } from '../../src/middleware/csrf.js';

function createTestApp(options?: Parameters<typeof csrfProtection>[0]) {
  const app = new Hono();
  app.use('*', csrfProtection(options));
  app.all('*', (c) => c.json({ ok: true }));
  return app;
}

function req(
  app: Hono,
  method: string,
  path: string,
  headers?: Record<string, string>
): Response | Promise<Response> {
  return app.request(path, { method, headers });
}

describe('csrfProtection', () => {
  const app = createTestApp();

  describe('safe methods', () => {
    it('allows GET without X-Requested-With', async () => {
      const res = await req(app, 'GET', '/', { Cookie: 'auth.session=abc' });
      expect(res.status).toBe(200);
    });

    it('allows HEAD without X-Requested-With', async () => {
      const res = await req(app, 'HEAD', '/', { Cookie: 'auth.session=abc' });
      expect(res.status).toBe(200);
    });

    it('allows OPTIONS without X-Requested-With', async () => {
      const res = await req(app, 'OPTIONS', '/', { Cookie: 'auth.session=abc' });
      expect(res.status).toBe(200);
    });
  });

  describe('state-changing methods with cookies', () => {
    it('rejects POST without X-Requested-With when cookies present', async () => {
      const res = await req(app, 'POST', '/', { Cookie: 'auth.session=abc' });
      expect(res.status).toBe(403);
      const body = await res.json<{ error: string }>();
      expect(body.error).toBe('Forbidden');
    });

    it('rejects PUT without X-Requested-With when cookies present', async () => {
      const res = await req(app, 'PUT', '/', { Cookie: 'auth.session=abc' });
      expect(res.status).toBe(403);
    });

    it('rejects PATCH without X-Requested-With when cookies present', async () => {
      const res = await req(app, 'PATCH', '/', { Cookie: 'auth.session=abc' });
      expect(res.status).toBe(403);
    });

    it('rejects DELETE without X-Requested-With when cookies present', async () => {
      const res = await req(app, 'DELETE', '/', { Cookie: 'auth.session=abc' });
      expect(res.status).toBe(403);
    });

    it('allows POST with X-Requested-With header', async () => {
      const res = await req(app, 'POST', '/', {
        Cookie: 'auth.session=abc',
        'X-Requested-With': 'XMLHttpRequest',
      });
      expect(res.status).toBe(200);
    });

    it('allows DELETE with X-Requested-With header', async () => {
      const res = await req(app, 'DELETE', '/', {
        Cookie: 'auth.session=abc',
        'X-Requested-With': 'XMLHttpRequest',
      });
      expect(res.status).toBe(200);
    });
  });

  describe('requests without cookies', () => {
    it('allows POST without cookies and without X-Requested-With', async () => {
      const res = await req(app, 'POST', '/');
      expect(res.status).toBe(200);
    });

    it('allows DELETE without cookies and without X-Requested-With', async () => {
      const res = await req(app, 'DELETE', '/');
      expect(res.status).toBe(200);
    });
  });

  describe('excludePaths', () => {
    const appWithExcludes = createTestApp({ excludePaths: ['/auth/'] });

    it('skips CSRF check for excluded paths', async () => {
      const res = await req(appWithExcludes, 'POST', '/auth/sign-in', {
        Cookie: 'auth.session=abc',
      });
      expect(res.status).toBe(200);
    });

    it('still checks CSRF for non-excluded paths', async () => {
      const res = await req(appWithExcludes, 'POST', '/admin/pages', {
        Cookie: 'auth.session=abc',
      });
      expect(res.status).toBe(403);
    });
  });
});
