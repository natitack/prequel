/**
 * Maps a Better Auth session to the UserContext the gateway forwards. Every realm is single-owner,
 * so `permissions` is always empty and authorization is the owner gate, keyed on `email`.
 */

import type { UserContext } from '@workers/shared';

export function mapSessionToUserContext(session: {
  user: { id: string; email: string };
  session: { createdAt: string | Date };
}): UserContext {
  return {
    userId: session.user.id,
    email: session.user.email,
    permissions: [],
    authenticatedAt: new Date(session.session.createdAt).toISOString(),
  };
}
