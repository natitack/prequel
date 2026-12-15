/**
 * Invitation management for invite-only products, mounted outside `/auth/`, which is CSRF-exempt.
 * Every query targets the resolved realm's own database, so invitations never pool across products.
 */

import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import {
  createInvitationRequestSchema,
  type InvitationSummary,
  type InvitationStatus,
} from '@workers/shared';
import { requireAuth } from '../middleware.js';
import { requireProductOwner } from '../middleware/owner-gate.js';
import { resolveAuthInstance, type ResolvedAuthInstance } from '../auth.js';
import {
  createInvitation,
  deleteSessionsForEmail,
  invitationStatus,
  listInvitations,
  normalizeEmail,
  revokeInvitation,
  type InvitationRow,
} from '../invitations/store.js';
import { invalidateSignInVerdict } from '../invitations/policy.js';
import { sendAuthEmail, escapeHtml } from '../email.js';
import type { Env, AppVariables } from '../env.js';

const invitationRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// The owner gate is host-derived (no `product:` pin): the resolved product is the subject.
invitationRoutes.use('*', requireAuth());
invitationRoutes.use('*', requireProductOwner());

/** 404, not 403, so a product without invitations cannot tell the subtree exists. */
invitationRoutes.use('*', async (c, next) => {
  if (instanceFor(c).signInMode !== 'invite-only') return c.notFound();
  return next();
});

function instanceFor(c: { env: Env; var: Pick<AppVariables, 'product'> }): ResolvedAuthInstance {
  return resolveAuthInstance(c.env, c.var.product);
}

function toSummary(row: InvitationRow, now: Date): InvitationSummary {
  return {
    id: row.id,
    email: row.email,
    invitedBy: row.invitedBy,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    redeemedAt: row.redeemedAt,
    status: invitationStatus(row, now) satisfies InvitationStatus,
    note: row.note,
  };
}

invitationRoutes.get('/', async (c) => {
  const instance = instanceFor(c);
  const now = new Date();
  const rows = await listInvitations(instance.database);
  return c.json({ invitations: rows.map((row) => toSummary(row, now)) });
});

/**
 * Idempotent: a live invitation for the address is returned, the natural resend gesture.
 */
invitationRoutes.post('/', zValidator('json', createInvitationRequestSchema), async (c) => {
  const instance = instanceFor(c);
  const { email, note } = c.req.valid('json');
  const invitee = normalizeEmail(email);
  const issuer = c.get('userContext')?.email ?? '';

  // Owners are already admitted by the manifest allow-list, so an invitation would be a no-op.
  if ((instance.owners ?? []).includes(invitee)) {
    return c.json({ error: 'already_an_owner' }, 409);
  }

  const now = new Date();
  const { row, created } = await createInvitation(instance.database, {
    email: invitee,
    invitedBy: issuer,
    ttlHours: instance.inviteTtlHours,
    note,
    now,
    id: crypto.randomUUID(),
  });

  // Drop the cached verdict, so the invitee can sign in now rather than hit a stale denial.
  invalidateSignInVerdict(instance.realm, invitee);

  // Insert before the email: a send failure must not lose the invitation.
  let emailed = false;
  try {
    const messageId = await sendAuthEmail({
      sender: instance.email,
      to: invitee,
      subject: `You're invited to ${escapeHtml(instance.realm)}`,
      html:
        `<p>You have been invited to sign in at ` +
        `<a href="${escapeHtml(instance.baseURL)}">${escapeHtml(instance.baseURL)}</a>.</p>` +
        `<p>Use this email address to sign in — no invite code is needed.</p>`,
      text:
        `You have been invited to sign in at ${instance.baseURL}.\n` +
        `Use this email address to sign in — no invite code is needed.`,
    });
    emailed = true;
    // The `messageId` joins Cloudflare's Activity log (31-day retention); no address is logged.
    console.info(
      JSON.stringify({
        level: 'info',
        event: 'invite_email_sent',
        realm: instance.realm,
        messageId,
      })
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'invite_email_failed',
        realm: instance.realm,
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }

  return c.json({ invitation: toSummary(row, now), emailed }, created ? 201 : 200);
});

/**
 * Revoking marks the row revoked, ends the invitee's live sessions (Better Auth sessions last
 * 7 days, so without this revocation is cosmetic), and drops the cached verdict.
 */
invitationRoutes.delete('/:id', async (c) => {
  const instance = instanceFor(c);
  const now = new Date();
  const row = await revokeInvitation(instance.database, c.req.param('id'), now);
  if (!row) {
    return c.json({ error: 'not_found' }, 404);
  }

  await deleteSessionsForEmail(instance.database, row.email);
  invalidateSignInVerdict(instance.realm, row.email);

  return c.json({ id: row.id, revokedAt: row.revokedAt ?? now.toISOString() });
});

export default invitationRoutes;
