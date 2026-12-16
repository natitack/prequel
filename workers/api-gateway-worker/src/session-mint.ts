/**
 * Minting a Better Auth session outside Better Auth: test-login and the owner bootstrap both sign
 * a person in without a credential ceremony, so both write the rows and the cookie themselves.
 */

import type { Context } from 'hono';
import { setCookie } from 'hono/cookie';
import { envRecord } from '@workers/shared';
import type { ResolvedAuthInstance } from './auth.js';
import type { Env, AppVariables } from './env.js';

const DEFAULT_BA_SECRET = 'better-auth-secret-12345678901234567890';
const SESSION_TTL_MS = 60 * 60 * 1000;

/** Finds or creates the user in one statement; `DO NOTHING` would return no row on conflict. */
export async function findOrCreateUser(
  db: D1Database,
  email: string,
  name: string
): Promise<{ id: string }> {
  const now = new Date().toISOString();
  const row = await db
    .prepare(
      'INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") ' +
        'VALUES (?, ?, ?, 1, ?, ?) ' +
        'ON CONFLICT(email) DO UPDATE SET "updatedAt" = excluded."updatedAt" ' +
        'RETURNING id'
    )
    .bind(crypto.randomUUID(), name, email, now, now)
    .first<{ id: string }>();

  /* istanbul ignore next -- unreachable: DO UPDATE always touches a row, so `RETURNING` yields
     one; this throws if a change to the conflict clause loses it. */
  if (!row) throw new Error(`findOrCreateUser: no row returned for '${email}'`);
  return row;
}

/** A one-hour session row for the user; returns its raw token. */
export async function insertSession(db: D1Database, userId: string): Promise<string> {
  const sessionToken = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db
    .prepare(
      'INSERT INTO session (id, userId, token, "expiresAt", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(
      crypto.randomUUID(),
      userId,
      sessionToken,
      expiresAt.toISOString(),
      now.toISOString(),
      now.toISOString()
    )
    .run();
  return sessionToken;
}

/** Better Auth's signed value: the token, a dot, and the base64 HMAC-SHA256 of the token alone. */
export async function signCookieValue(value: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return `${value}.${btoa(String.fromCharCode(...new Uint8Array(signature)))}`;
}

/** Sets the session cookie for a raw token, with the resolved instance's name and flags. */
export async function setSessionCookie(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  sessionToken: string,
  instance: Pick<ResolvedAuthInstance, 'sessionCookieName' | 'cookieSecure'>
): Promise<void> {
  const baSecret = envRecord<string>(c.env).BETTER_AUTH_SECRET ?? DEFAULT_BA_SECRET;
  setCookie(c, instance.sessionCookieName, await signCookieValue(sessionToken, baSecret), {
    path: '/',
    httpOnly: true,
    secure: instance.cookieSecure,
    sameSite: 'Lax',
    maxAge: SESSION_TTL_MS / 1000,
  });
}
