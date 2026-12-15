/**
 * Auth Routes Tests — Better Auth handler + custom endpoints
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { env } from 'cloudflare:workers';
import { cleanupTestData, fetchAs } from '../helpers.js';

/** The notes SPA's proxy: every request names the notes realm. */
const notesFetch = fetchAs('notes');

/**
 * Helper: create a test-login session and return the session cookie string.
 */
async function createTestSession(
  options: { email?: string; name?: string } = {}
): Promise<{ cookie: string; body: Record<string, unknown> }> {
  const response = await notesFetch('http://localhost/auth/test-login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Test-Secret': 'test-e2e-secret',
    },
    body: JSON.stringify({
      email: options.email ?? 'test@example.com',
      name: options.name ?? 'Test User',
    }),
  });

  expect(response.status).toBe(200);

  const setCookie = response.headers.get('Set-Cookie');
  expect(setCookie).toBeTruthy();

  // Extract just the cookie name=value pair (before the first semicolon)
  const cookie = setCookie!.split(';')[0];

  const body = (await response.json()) as Record<string, unknown>;
  return { cookie, body };
}

describe('Auth Routes', () => {
  beforeEach(async () => {
    await cleanupTestData();
  });

  describe('GET /auth/me', () => {
    it('returns 401 without session', async () => {
      const response = await notesFetch('http://localhost/auth/me');
      expect(response.status).toBe(401);
      const body = await response.json();
      expect(body).toEqual({ error: 'Unauthorized' });
    });

    it('returns the session user and nothing more', async () => {
      const { cookie } = await createTestSession({ email: 'me@example.com' });

      const response = await notesFetch('http://localhost/auth/me', {
        headers: { Cookie: cookie },
      });
      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body.email).toBe('me@example.com');
      expect(typeof body.userId).toBe('string');
      expect(typeof body.authenticatedAt).toBe('string');
      // No product grants permissions, and a session carries the user and nothing else.
      expect(body.permissions).toEqual([]);
      expect(Object.keys(body).sort()).toEqual([
        'authenticatedAt',
        'email',
        'permissions',
        'userId',
      ]);
    });
  });

  describe('POST /auth/test-login', () => {
    it('returns 403 without X-Test-Secret header', async () => {
      const response = await notesFetch('http://localhost/auth/test-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'test@example.com' }),
      });
      expect(response.status).toBe(403);
    });

    it("creates a session in the request's realm and returns its Set-Cookie", async () => {
      const { cookie, body } = await createTestSession({
        email: 'session@example.com',
        name: 'Session User',
      });
      expect(cookie.startsWith('notes.session_token=')).toBe(true);
      expect(body).toMatchObject({
        user: { email: 'session@example.com', name: 'Session User' },
        message: 'Test session created',
      });
    });

    it('is idempotent — same email does not create duplicate users', async () => {
      await createTestSession({ email: 'idempotent@example.com' });
      await createTestSession({ email: 'idempotent@example.com' });

      const result = await env
        .AUTH_DB_NOTES!.prepare('SELECT COUNT(*) as count FROM "user" WHERE email = ?')
        .bind('idempotent@example.com')
        .first<{ count: number }>();
      expect(result?.count).toBe(1);
    });
  });

  describe('DELETE /auth/test-login', () => {
    it('returns 403 without X-Test-Secret header', async () => {
      const response = await notesFetch('http://localhost/auth/test-login', {
        method: 'DELETE',
      });
      expect(response.status).toBe(403);
    });

    it('cleans up test users and invalidates sessions', async () => {
      const { cookie } = await createTestSession({ email: 'test@example.com' });

      const meResponse = await notesFetch('http://localhost/auth/me', {
        headers: { Cookie: cookie },
      });
      expect(meResponse.status).toBe(200);

      const cleanup = await notesFetch('http://localhost/auth/test-login', {
        method: 'DELETE',
        headers: { 'X-Test-Secret': 'test-e2e-secret' },
      });
      expect(await cleanup.json()).toEqual({ message: 'Test users cleaned up' });

      const meAfterCleanup = await notesFetch('http://localhost/auth/me', {
        headers: { Cookie: cookie },
      });
      expect(meAfterCleanup.status).toBe(401);
    });
  });

  describe('Better Auth handler', () => {
    it('responds to auth routes (catch-all)', async () => {
      // Better Auth should handle unknown auth routes with a proper response
      const response = await notesFetch('http://localhost/auth/nonexistent');
      expect(response).toBeDefined();
      // Better Auth returns 404 for unmatched routes
      expect(response.status).toBeGreaterThanOrEqual(400);
    });
  });
});
