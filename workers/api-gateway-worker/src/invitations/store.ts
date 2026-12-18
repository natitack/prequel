/**
 * Realm-scoped sign-in invitations, always on the realm's own database (`instance.database`).
 */

import type { InvitationStatus } from '@workers/shared';

export interface InvitationRow {
  id: string;
  email: string;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  redeemedAt: string | null;
  redeemedBy: string | null;
  note: string | null;
}

/** Insert and lookup must agree, or the unique index and the sign-in policy disagree. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** A revoked invitation is revoked even if it was redeemed first. */
export function invitationStatus(row: InvitationRow, now: Date): InvitationStatus {
  if (row.revokedAt) return 'revoked';
  if (row.redeemedAt) return 'accepted';
  return row.expiresAt > now.toISOString() ? 'pending' : 'expired';
}

/** A redeemed invitation keeps granting access: `expiresAt` bounds only unused invitations. */
export async function isEmailInvited(db: D1Database, email: string, now: Date): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 FROM sign_in_invitation
        WHERE email = ?1
          AND revokedAt IS NULL
          AND (redeemedAt IS NOT NULL OR expiresAt > ?2)
        LIMIT 1`
    )
    .bind(normalizeEmail(email), now.toISOString())
    .first();
  return row !== null;
}

export async function listInvitations(db: D1Database): Promise<InvitationRow[]> {
  const { results } = await db
    .prepare(`SELECT * FROM sign_in_invitation ORDER BY createdAt DESC`)
    .all<InvitationRow>();
  return results ?? [];
}

export interface CreateInvitationInput {
  email: string;
  invitedBy: string;
  ttlHours: number;
  note?: string;
  now: Date;
  /** Injected for the same reason; must be unguessable in production. */
  id: string;
}

/**
 * Idempotent: re-inviting an outstanding address returns its row, not a second one, and renews it
 * once it has expired.
 */
export async function createInvitation(
  db: D1Database,
  input: CreateInvitationInput
): Promise<{ row: InvitationRow; created: boolean }> {
  const email = normalizeEmail(input.email);
  const existing = await db
    .prepare(
      `SELECT * FROM sign_in_invitation
        WHERE email = ?1 AND revokedAt IS NULL AND redeemedAt IS NULL
        LIMIT 1`
    )
    .bind(email)
    .first<InvitationRow>();
  const createdAt = input.now.toISOString();
  const expiresAt = new Date(input.now.getTime() + input.ttlHours * 3_600_000).toISOString();
  if (existing) {
    if (existing.expiresAt > createdAt) return { row: existing, created: false };
    await db
      .prepare(`UPDATE sign_in_invitation SET expiresAt = ?1 WHERE id = ?2`)
      .bind(expiresAt, existing.id)
      .run();
    return { row: { ...existing, expiresAt }, created: false };
  }

  await db
    .prepare(
      `INSERT INTO sign_in_invitation
         (id, email, invitedBy, createdAt, expiresAt, revokedAt, redeemedAt, redeemedBy, note)
       VALUES (?1, ?2, ?3, ?4, ?5, NULL, NULL, NULL, ?6)`
    )
    .bind(
      input.id,
      email,
      normalizeEmail(input.invitedBy),
      createdAt,
      expiresAt,
      input.note ?? null
    )
    .run();

  return {
    row: {
      id: input.id,
      email,
      invitedBy: normalizeEmail(input.invitedBy),
      createdAt,
      expiresAt,
      revokedAt: null,
      redeemedAt: null,
      redeemedBy: null,
      note: input.note ?? null,
    },
    created: true,
  };
}

/**
 * Revokes every invitation the row's address holds: an accepted one beside it would still admit
 * them. One already revoked changes nothing. Returns the row, or null for an unknown id.
 */
export async function revokeInvitation(
  db: D1Database,
  id: string,
  now: Date
): Promise<InvitationRow | null> {
  const revokedAt = now.toISOString();
  await db
    .prepare(
      `UPDATE sign_in_invitation SET revokedAt = ?1
        WHERE revokedAt IS NULL
          AND email = (SELECT email FROM sign_in_invitation WHERE id = ?2 AND revokedAt IS NULL)`
    )
    .bind(revokedAt, id)
    .run();
  return db
    .prepare(`SELECT * FROM sign_in_invitation WHERE id = ?1`)
    .bind(id)
    .first<InvitationRow>();
}

/** Idempotent on `redeemedAt IS NULL`, so a second verification keeps the first stamp. */
export async function markRedeemed(
  db: D1Database,
  email: string,
  userId: string,
  now: Date
): Promise<void> {
  await db
    .prepare(
      `UPDATE sign_in_invitation
          SET redeemedAt = ?1, redeemedBy = ?2
        WHERE email = ?3 AND revokedAt IS NULL AND redeemedAt IS NULL`
    )
    .bind(now.toISOString(), userId, normalizeEmail(email))
    .run();
}

/** Revocation needs this: sessions last 7 days; the 5-minute cookie cache is a residual window. */
export async function deleteSessionsForEmail(db: D1Database, email: string): Promise<void> {
  await db
    .prepare(`DELETE FROM session WHERE userId IN (SELECT id FROM "user" WHERE email = ?1)`)
    .bind(normalizeEmail(email))
    .run();
}
