/** Invitation store and sign-in policy, against a real miniflare D1 with a migrated realm store. */

import { describe, it, expect, beforeEach } from 'vitest';
import { env } from 'cloudflare:workers';
import { authDbBindingName, realmsInUse } from '@workers/product-manifest';
import {
  createInvitation,
  deleteSessionsForEmail,
  invitationStatus,
  isEmailInvited,
  listInvitations,
  markRedeemed,
  normalizeEmail,
  revokeInvitation,
  type InvitationRow,
} from '../src/invitations/store.js';
import {
  isSignInAuthorized,
  invalidateSignInVerdict,
  resetSignInVerdictCache,
  SILENT_DROP_PATHS,
} from '../src/invitations/policy.js';

const bindings = env as unknown as Record<string, D1Database | undefined>;
const db = bindings.AUTH_DB_NOTES as D1Database;

const NOW = new Date('2026-01-01T00:00:00.000Z');
const later = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

let seq = 0;
const nextId = () => `inv_${++seq}`;

async function invite(email: string, opts: { ttlHours?: number; now?: Date } = {}) {
  return createInvitation(db, {
    email,
    invitedBy: 'owner@example.com',
    ttlHours: opts.ttlHours ?? 168,
    now: opts.now ?? NOW,
    id: nextId(),
  });
}

beforeEach(async () => {
  await db.prepare('DELETE FROM sign_in_invitation').run();
  resetSignInVerdictCache();
});

describe('the invitation migration reached every realm store', () => {
  it('has sign_in_invitation in every bound realm database', async () => {
    // A hardcoded migration list in setup.ts would leave this table out of the tests.
    for (const name of realmsInUse().map(authDbBindingName)) {
      const realm = bindings[name];
      expect(realm, `${name} is not bound in vitest.config.ts`).toBeDefined();
      const row = await realm!
        .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='sign_in_invitation'`)
        .first();
      expect(row, `${name} is missing sign_in_invitation`).toBeTruthy();
    }
  });
});

describe('createInvitation', () => {
  it('normalizes the address so lookup and the unique index agree', async () => {
    const { row } = await invite('  Ops@Example.COM ');
    expect(row.email).toBe('ops@example.com');
    expect(await isEmailInvited(db, 'OPS@example.com', NOW)).toBe(true);
  });

  it('is idempotent for a live invitation (the natural "resend")', async () => {
    const first = await invite('a@example.com');
    const second = await invite('a@example.com');
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.row.id).toBe(first.row.id);
    expect(await listInvitations(db)).toHaveLength(1);
  });

  it('allows a fresh invitation after revocation', async () => {
    const first = await invite('a@example.com');
    await revokeInvitation(db, first.row.id, NOW);
    const second = await invite('a@example.com');
    expect(second.created).toBe(true);
    expect(second.row.id).not.toBe(first.row.id);

    await revokeInvitation(db, first.row.id, later(1));
    expect(await isEmailInvited(db, 'a@example.com', later(2))).toBe(true);
  });

  it('renews an expired, unused invitation rather than returning a dead one', async () => {
    const first = await invite('a@example.com', { ttlHours: 1 });
    const again = await invite('a@example.com', { ttlHours: 1, now: later(5) });
    expect(again.created).toBe(false);
    expect(again.row.id).toBe(first.row.id);
    expect(again.row.expiresAt).toBe(later(6).toISOString());
    expect(await isEmailInvited(db, 'a@example.com', later(5.5))).toBe(true);
  });

  it('derives expiry from the TTL', async () => {
    const { row } = await invite('a@example.com', { ttlHours: 24 });
    expect(row.expiresAt).toBe(later(24).toISOString());
  });
});

describe('isEmailInvited — the acceptance rule', () => {
  it('accepts a live invitation and rejects an unknown address', async () => {
    await invite('a@example.com');
    expect(await isEmailInvited(db, 'a@example.com', NOW)).toBe(true);
    expect(await isEmailInvited(db, 'nobody@example.com', NOW)).toBe(false);
  });

  it('rejects an expired invitation that was never used', async () => {
    await invite('a@example.com', { ttlHours: 1 });
    expect(await isEmailInvited(db, 'a@example.com', later(2))).toBe(false);
  });

  it('KEEPS accepting a redeemed invitation after it would have expired', async () => {
    // Burning the invite on first use would lock out a user whose session lapsed.
    // expiresAt bounds acceptance of an unused invite only.
    await invite('a@example.com', { ttlHours: 1 });
    await markRedeemed(db, 'a@example.com', 'user_1', later(0.5));
    expect(await isEmailInvited(db, 'a@example.com', later(999))).toBe(true);
  });

  it('rejects a revoked invitation, even one already redeemed', async () => {
    const { row } = await invite('a@example.com');
    await markRedeemed(db, 'a@example.com', 'user_1', NOW);
    await revokeInvitation(db, row.id, later(1));
    expect(await isEmailInvited(db, 'a@example.com', later(2))).toBe(false);
  });

  it('rejects an address once any of its invitations is revoked', async () => {
    await invite('a@example.com');
    await markRedeemed(db, 'a@example.com', 'user_1', NOW);
    const second = await invite('a@example.com');
    expect(second.created).toBe(true);
    await invite('b@example.com');

    const revoked = await revokeInvitation(db, second.row.id, later(1));
    expect(revoked?.revokedAt).toBe(later(1).toISOString());
    expect(await isEmailInvited(db, 'a@example.com', later(2))).toBe(false);
    expect(await isEmailInvited(db, 'b@example.com', later(2))).toBe(true);
  });
});

describe('markRedeemed', () => {
  it('stamps who redeemed and when, and is idempotent', async () => {
    await invite('a@example.com');
    await markRedeemed(db, 'a@example.com', 'user_1', NOW);
    await markRedeemed(db, 'a@example.com', 'user_2', later(1));
    const [row] = await listInvitations(db);
    expect(row.redeemedBy).toBe('user_1');
    expect(row.redeemedAt).toBe(NOW.toISOString());
  });
});

describe('invitationStatus precedence', () => {
  const base: InvitationRow = {
    id: 'i',
    email: 'a@example.com',
    invitedBy: 'owner@example.com',
    createdAt: NOW.toISOString(),
    expiresAt: later(1).toISOString(),
    revokedAt: null,
    redeemedAt: null,
    redeemedBy: null,
    note: null,
  };

  it('ranks revoked above accepted above expired', () => {
    expect(invitationStatus(base, NOW)).toBe('pending');
    expect(invitationStatus({ ...base, expiresAt: NOW.toISOString() }, later(1))).toBe('expired');
    expect(invitationStatus({ ...base, redeemedAt: NOW.toISOString() }, later(999))).toBe(
      'accepted'
    );
    expect(
      invitationStatus(
        { ...base, redeemedAt: NOW.toISOString(), revokedAt: NOW.toISOString() },
        NOW
      )
    ).toBe('revoked');
  });
});

describe('deleteSessionsForEmail', () => {
  it('removes the invitee’s sessions so revocation is not cosmetic', async () => {
    // Without this, a revoked user keeps access for the 7-day session lifetime.
    await db
      .prepare(
        `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
         VALUES ('u1','U','a@example.com',1,'2026-01-01','2026-01-01')`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO session (id, expiresAt, token, createdAt, updatedAt, userId)
         VALUES ('s1','2027-01-01','tok','2026-01-01','2026-01-01','u1')`
      )
      .run();

    await deleteSessionsForEmail(db, 'A@Example.com');
    const left = await db.prepare(`SELECT id FROM session WHERE userId = 'u1'`).first();
    expect(left).toBeNull();
    await db.prepare(`DELETE FROM "user" WHERE id = 'u1'`).run();
  });
});

describe('isSignInAuthorized', () => {
  const invitePolicy = {
    realm: 'probe',
    database: db,
    owners: ['owner@example.com'],
    mode: 'invite-only' as const,
  };

  it('admits bootstrap owners and invitees, rejects everyone else', async () => {
    await invite('guest@example.com');
    expect(await isSignInAuthorized(invitePolicy, 'Owner@Example.com', NOW)).toBe(true);
    expect(await isSignInAuthorized(invitePolicy, 'guest@example.com', NOW)).toBe(true);
    expect(await isSignInAuthorized(invitePolicy, 'stranger@example.com', NOW)).toBe(false);
  });

  it('never touches D1 for allowlist products', async () => {
    // Allowlist products must behave byte-identically to before invitations
    // existed, so a broken store cannot affect them.
    const broken = {
      realm: 'probe',
      owners: ['owner@example.com'],
      mode: 'allowlist' as const,
      database: {
        prepare() {
          throw new Error('D1 must not be consulted');
        },
      } as unknown as D1Database,
    };
    expect(await isSignInAuthorized(broken, 'owner@example.com', NOW)).toBe(true);
    expect(await isSignInAuthorized(broken, 'guest@example.com', NOW)).toBe(false);
  });

  it('admits nobody when the owner list is empty — no mode is open', async () => {
    // An unset owner var resolves to []; the verdict fails closed rather than
    // reading "no list" as "no restriction".
    const unset = {
      realm: 'probe',
      owners: [],
      mode: 'allowlist' as const,
      database: {
        prepare() {
          throw new Error('D1 must not be consulted');
        },
      } as unknown as D1Database,
    };
    expect(await isSignInAuthorized(unset, 'anyone@example.com', NOW)).toBe(false);
  });

  it('falls back to the owner list when the store errors — never open, never locked out', async () => {
    const failing = {
      realm: 'probe',
      owners: ['owner@example.com'],
      mode: 'invite-only' as const,
      database: {
        prepare() {
          throw new Error('D1 unavailable');
        },
      } as unknown as D1Database,
    };
    expect(await isSignInAuthorized(failing, 'owner@example.com', NOW)).toBe(true);
    expect(await isSignInAuthorized(failing, 'guest@example.com', NOW)).toBe(false);
  });

  it('caches NEGATIVE verdicts too, so unknown addresses cannot force D1 reads', async () => {
    let reads = 0;
    const counting = {
      ...invitePolicy,
      database: {
        prepare(sql: string) {
          reads += 1;
          return db.prepare(sql);
        },
      } as unknown as D1Database,
    };
    expect(await isSignInAuthorized(counting, 'stranger@example.com', NOW)).toBe(false);
    expect(await isSignInAuthorized(counting, 'stranger@example.com', NOW)).toBe(false);
    expect(reads).toBe(1);
  });

  it('re-reads after the verdict is invalidated', async () => {
    expect(await isSignInAuthorized(invitePolicy, 'guest@example.com', NOW)).toBe(false);
    await invite('guest@example.com');
    // Without invalidation the invitee would wait out the cache TTL.
    invalidateSignInVerdict('probe', 'guest@example.com');
    expect(await isSignInAuthorized(invitePolicy, 'guest@example.com', NOW)).toBe(true);
  });

  it('keeps realms from sharing verdicts', async () => {
    await invite('guest@example.com');
    expect(await isSignInAuthorized(invitePolicy, 'guest@example.com', NOW)).toBe(true);
    const otherRealm = { ...invitePolicy, realm: 'other', owners: [] };
    // Same address, different realm key → not served the cached "true".
    expect(await isSignInAuthorized(otherRealm, 'guest@example.com', NOW)).toBe(true);
    expect(
      await isSignInAuthorized({ ...otherRealm, mode: 'allowlist' as const }, 'guest@x.com', NOW)
    ).toBe(false);
  });

  it('rejects a blank address without consulting anything', async () => {
    expect(await isSignInAuthorized(invitePolicy, '   ', NOW)).toBe(false);
  });
});

describe('SILENT_DROP_PATHS', () => {
  it('covers exactly the send endpoints, not the verify ones', () => {
    // Verify paths are safe to 403: a token only exists if we sent it, so
    // there is no membership to leak. Send paths are the oracle.
    expect(SILENT_DROP_PATHS.has('/sign-in/magic-link')).toBe(true);
    expect(SILENT_DROP_PATHS.has('/email-otp/send-verification-otp')).toBe(true);
    expect(SILENT_DROP_PATHS.has('/magic-link/verify')).toBe(false);
    expect(SILENT_DROP_PATHS.has('/sign-up/email')).toBe(false);
  });
});

describe('normalizeEmail', () => {
  it('is the single definition insert and lookup share', () => {
    expect(normalizeEmail('  A@B.COM ')).toBe('a@b.com');
    expect(normalizeEmail('')).toBe('');
  });
});
