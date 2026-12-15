/**
 * `GET /auth/owner-bootstrap?token=…`: the first sign-in of a deployment with no email. `pnpm run
 * deploy` stores `OWNER_BOOTSTRAP` as `<sha256 hex of the token>.<expiry epoch ms>`; the token
 * signs the first owner in once, before it expires. Single use is a `CONTROL_KV` marker written
 * before the session is minted, so two visits racing across colos could both pass; 256 bits and
 * fifteen minutes bound that to the token's holder.
 */

import type { Context } from 'hono';
import { timingSafeEqual } from '@workers/shared';
import { resolveAuthInstance } from '../auth.js';
import type { Env, AppVariables } from '../env.js';
import { findOrCreateUser, insertSession, setSessionCookie } from '../session-mint.js';

export const OWNER_BOOTSTRAP_USED_PREFIX = 'owner-bootstrap:used:';
const KV_MIN_TTL_S = 60;

type Ctx = Context<{ Bindings: Env; Variables: AppVariables }>;

function parseArmed(value: string | undefined): { hash: string; expiresAt: number } | null {
  const match = /^([0-9a-f]{64})\.(\d+)$/.exec(value ?? '');
  return match ? { hash: match[1], expiresAt: Number(match[2]) } : null;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function firstOwner(c: Ctx): string | null {
  const envVar = c.var.product.auth.signIn.ownerEmailEnvVar;
  const raw = (c.env as unknown as Record<string, unknown>)[envVar];
  const first = typeof raw === 'string' ? raw.split(',')[0]?.trim() : '';
  return first ? first.toLowerCase() : null;
}

export async function ownerBootstrap(c: Ctx): Promise<Response> {
  const armed = parseArmed(c.env.OWNER_BOOTSTRAP);
  const owner = firstOwner(c);
  if (!armed || !owner) return c.json({ error: 'not_found' }, 404);

  const token = c.req.query('token') ?? '';
  if (!timingSafeEqual(await sha256Hex(token), armed.hash)) {
    return c.json({ error: 'forbidden' }, 403);
  }

  const now = Date.now();
  const expired = {
    error: 'bootstrap_expired',
    message:
      'This sign-in link has expired or been used. Get another: pnpm run deploy -- --bootstrap',
  };
  if (now >= armed.expiresAt) return c.json(expired, 410);

  const kv = c.env.CONTROL_KV;
  if (!kv) return c.json({ error: 'bootstrap_unavailable' }, 503);
  const marker = `${OWNER_BOOTSTRAP_USED_PREFIX}${armed.hash}`;
  if ((await kv.get(marker)) !== null) return c.json(expired, 410);
  const ttl = Math.max(KV_MIN_TTL_S, Math.ceil((armed.expiresAt - now) / 1000));
  await kv.put(marker, String(now), { expirationTtl: ttl });

  const instance = resolveAuthInstance(c.env, c.var.product);
  const user = await findOrCreateUser(instance.database, owner, 'Owner');
  const sessionToken = await insertSession(instance.database, user.id);
  await setSessionCookie(c, sessionToken, instance);
  return c.redirect('/', 302);
}
