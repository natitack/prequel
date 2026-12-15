import { describe, it, expect } from 'vitest';
import { mapSessionToUserContext } from '../../src/middleware/session-context.js';

describe('mapSessionToUserContext', () => {
  it('maps a session to its user, with no permissions', () => {
    expect(
      mapSessionToUserContext({
        user: { id: 'u1', email: 'a@b.com' },
        session: { createdAt: '2026-01-01T00:00:00.000Z' },
      })
    ).toEqual({
      userId: 'u1',
      email: 'a@b.com',
      permissions: [],
      authenticatedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('accepts a Date createdAt, as Better Auth returns it', () => {
    const ctx = mapSessionToUserContext({
      user: { id: 'u2', email: 'b@c.com' },
      session: { createdAt: new Date('2026-02-03T04:05:06.000Z') },
    });
    expect(ctx.authenticatedAt).toBe('2026-02-03T04:05:06.000Z');
  });

  it('carries the user’s id, email, permissions and sign-in time, and nothing else', () => {
    const ctx = mapSessionToUserContext({
      user: { id: 'u3', email: 'c@d.com' },
      session: { createdAt: '2026-01-01T00:00:00.000Z' },
    });
    expect(Object.keys(ctx).sort()).toEqual(['authenticatedAt', 'email', 'permissions', 'userId']);
  });
});
