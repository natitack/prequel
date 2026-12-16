/**
 * `/invitations`: the owner of an invite-only product issues, lists and revokes invitations in
 * that product's own realm. Driven through the whole gateway, with a capturing email binding.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { Hono } from 'hono';
import type { InvitationSummary } from '@workers/shared';
import { warmUpBudget } from '../../src/test-helpers/fs-scaled-budget';
import worker from '../../src/index.js';
import invitationRoutes from '../../src/routes/invitations.js';
import type { Env, AppVariables } from '../../src/env.js';
import { cleanupTestData, createProductSession, productHost } from '../helpers.js';
import { productFixture } from '../fixtures.js';
import { LOCAL_FRONT_DOOR_PORT } from '@workers/product-manifest';

const NOTES = productHost('notes');
// The `NOTES_OWNER_EMAILS` vitest.config.ts binds.
const OWNER = 'owner@example.com';

interface Sent {
  to: string;
  subject: string;
  html: string;
  text: string;
}
const sent: Sent[] = [];
const capture = {
  send: (message: Sent) => {
    sent.push(message);
    return Promise.resolve({ messageId: 'msg-1' });
  },
} as unknown as SendEmail;

const baseEnv = env as unknown as Env;
const withEmail = { ...baseEnv, EMAIL: capture } as Env;
const withoutEmail = { ...baseEnv, EMAIL: undefined } as Env;

async function call(
  path: string,
  init: { method?: string; cookie?: string; body?: unknown; csrf?: boolean } = {},
  requestEnv: Env = withEmail
): Promise<Response> {
  const headers: Record<string, string> = { 'X-Forwarded-Host': NOTES };
  if (init.cookie) headers.Cookie = init.cookie;
  if (init.cookie && init.csrf !== false) headers['X-Requested-With'] = 'vitest';
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request(`http://localhost${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
    requestEnv,
    ctx
  );
  await waitOnExecutionContext(ctx);
  return res;
}

type Created = { invitation: InvitationSummary; emailed: boolean };

let owner: string;
let member: string;

beforeAll(async () => {
  await call('/');
}, warmUpBudget(env));

beforeEach(async () => {
  sent.length = 0;
  await baseEnv.AUTH_DB_NOTES!.prepare('DELETE FROM sign_in_invitation').run();
  await cleanupTestData();
  owner = await createProductSession('notes', { email: OWNER });
  member = await createProductSession('notes', { email: 'member@example.com' });
});

afterAll(async () => {
  await baseEnv.AUTH_DB_NOTES!.prepare('DELETE FROM sign_in_invitation').run();
  await cleanupTestData();
});

describe('who may reach /invitations', () => {
  it('401s without a session', async () => {
    expect((await call('/invitations')).status).toBe(401);
  });

  it('403s a signed-in non-owner', async () => {
    const res = await call('/invitations', { cookie: member });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Forbidden' });
  });

  it('refuses an owner’s state-changing call without the CSRF header', async () => {
    const res = await call('/invitations', {
      method: 'POST',
      cookie: owner,
      csrf: false,
      body: { email: 'guest@example.com' },
    });
    expect(res.status).toBe(403);
  });

  it('404s on a product that is not invite-only, as if the subtree did not exist', async () => {
    const allowlist = productFixture('plain', {
      routeGroups: ['preferences', 'invitations'],
      auth: { signIn: { mode: 'allowlist', ownerEmailEnvVar: 'PLAIN_OWNER_EMAILS' } },
    });
    const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();
    app.use('*', async (c, next) => {
      c.set('product', allowlist);
      // The debug user stands in for a session, so only the invite-only check decides.
      c.set('isDebugMode', true);
      await next();
    });
    app.route('/invitations', invitationRoutes);
    const res = await app.request('/invitations', {}, {
      ...baseEnv,
      AUTH_DB_PLAIN: baseEnv.AUTH_DB_NOTES,
      PLAIN_OWNER_EMAILS: 'debug@example.com',
    } as Env);
    expect(res.status).toBe(404);
  });
});

describe('POST /invitations', () => {
  it('creates a pending invitation, issued by the owner, and emails the invitee', async () => {
    const res = await call('/invitations', {
      method: 'POST',
      cookie: owner,
      body: { email: 'Guest@Example.com', note: 'book club' },
    });
    expect(res.status).toBe(201);
    const { invitation, emailed } = (await res.json()) as Created;
    expect(invitation).toMatchObject({
      email: 'guest@example.com',
      invitedBy: OWNER,
      status: 'pending',
      note: 'book club',
      revokedAt: null,
      redeemedAt: null,
    });
    expect(emailed).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('guest@example.com');
    expect(sent[0].text).toContain(`http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`);
  });

  it('returns the live invitation again, with 200, rather than a second one', async () => {
    const first = (await (
      await call('/invitations', {
        method: 'POST',
        cookie: owner,
        body: { email: 'g@example.com' },
      })
    ).json()) as Created;
    const again = await call('/invitations', {
      method: 'POST',
      cookie: owner,
      body: { email: 'g@example.com' },
    });
    expect(again.status).toBe(200);
    expect(((await again.json()) as Created).invitation.id).toBe(first.invitation.id);
  });

  it('keeps the invitation when the email cannot be sent', async () => {
    const res = await call(
      '/invitations',
      { method: 'POST', cookie: owner, body: { email: 'unsent@example.com' } },
      withoutEmail
    );
    expect(res.status).toBe(201);
    expect(((await res.json()) as Created).emailed).toBe(false);
    const list = (await (await call('/invitations', { cookie: owner })).json()) as {
      invitations: InvitationSummary[];
    };
    expect(list.invitations.map((i) => i.email)).toEqual(['unsent@example.com']);
  });

  it('409s an owner’s own address: the owner list already admits it', async () => {
    const res = await call('/invitations', {
      method: 'POST',
      cookie: owner,
      body: { email: 'Owner@Example.com' },
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'already_an_owner' });
    expect(sent).toHaveLength(0);
  });

  it('400s a body that is not an address', async () => {
    const res = await call('/invitations', {
      method: 'POST',
      cookie: owner,
      body: { email: 'not-an-address' },
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /invitations', () => {
  it('lists the realm’s invitations with their status', async () => {
    for (const email of ['a@example.com', 'b@example.com']) {
      await call('/invitations', { method: 'POST', cookie: owner, body: { email } });
    }
    const res = await call('/invitations', { cookie: owner });
    expect(res.status).toBe(200);
    const { invitations } = (await res.json()) as { invitations: InvitationSummary[] };
    expect(invitations.map((i) => i.email).sort()).toEqual(['a@example.com', 'b@example.com']);
    expect(invitations.every((i) => i.status === 'pending')).toBe(true);
  });
});

describe('DELETE /invitations/:id', () => {
  it('revokes the invitation and ends the invitee’s sessions', async () => {
    const { invitation } = (await (
      await call('/invitations', {
        method: 'POST',
        cookie: owner,
        body: { email: 'leaver@example.com' },
      })
    ).json()) as Created;
    const leaver = await createProductSession('notes', { email: 'leaver@example.com' });
    expect((await call('/auth/me', { cookie: leaver })).status).toBe(200);

    const res = await call(`/invitations/${invitation.id}`, { method: 'DELETE', cookie: owner });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { id: string; revokedAt: string };
    expect(body.id).toBe(invitation.id);
    expect(typeof body.revokedAt).toBe('string');

    expect((await call('/auth/me', { cookie: leaver })).status).toBe(401);
    const list = (await (await call('/invitations', { cookie: owner })).json()) as {
      invitations: InvitationSummary[];
    };
    expect(list.invitations[0].status).toBe('revoked');
  });

  it('404s an unknown id', async () => {
    const res = await call('/invitations/inv_missing', { method: 'DELETE', cookie: owner });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });
});
