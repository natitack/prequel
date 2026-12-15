/**
 * User Auth Middleware Tests
 * Tests for Better Auth session-based authentication middleware
 */

import { describe, it, expect, vi } from 'vitest';
import { Hono } from 'hono';
import type { UserContext } from '@workers/shared';
import { requireUserAuth } from '../../src/middleware/user-auth.js';
import type { SessionChecker } from '../../src/middleware/user-auth.js';

function createMockSession(
  overrides?: Partial<{ user: { id: string; email: string }; session: Record<string, unknown> }>
) {
  return {
    user: { id: 'user-123', email: 'test@example.com', ...overrides?.user },
    session: {
      createdAt: '2026-03-28T00:00:00.000Z',
      ...overrides?.session,
    },
  };
}

describe('requireUserAuth', () => {
  it('returns 401 when session checker returns null', async () => {
    const getSession: SessionChecker = vi.fn().mockResolvedValue(null);
    const app = new Hono();
    app.use('*', requireUserAuth(getSession));
    app.get('/', (c) => c.json({ ok: true }));

    const res = await app.request('/');
    expect(res.status).toBe(401);
  });

  it('sets userContext when session is valid', async () => {
    const session = createMockSession();
    const getSession: SessionChecker = vi.fn().mockResolvedValue(session);
    const app = new Hono<{ Variables: { userContext: UserContext } }>();
    app.use('*', requireUserAuth(getSession));
    app.get('/', (c) => {
      const ctx = c.get('userContext');
      return c.json(ctx);
    });

    const res = await app.request('/');
    expect(res.status).toBe(200);
    const data = await res.json<UserContext>();
    expect(data.userId).toBe('user-123');
    expect(data.email).toBe('test@example.com');
    expect(data.permissions).toEqual([]);
    expect(data.authenticatedAt).toBe('2026-03-28T00:00:00.000Z');
  });

  it('bypasses session check in debug mode', async () => {
    const getSession: SessionChecker = vi.fn().mockResolvedValue(null);
    const app = new Hono<{ Variables: { userContext: UserContext } }>();
    // Set isDebugMode before requireUserAuth
    app.use('*', async (c, next) => {
      c.set('isDebugMode' as never, true as never);
      return next();
    });
    app.use('*', requireUserAuth(getSession));
    app.get('/', (c) => c.json(c.get('userContext')));

    const res = await app.request('/');
    expect(res.status).toBe(200);
    const data = await res.json<UserContext>();
    expect(data.userId).toBe('debug|admin-user');
    expect(data.permissions).toEqual([]);
    expect(getSession).not.toHaveBeenCalled();
  });
});
