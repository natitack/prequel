/** Sign-in invitation schemas, in `@workers/shared` so the SPA validates the same shapes. */

import { z } from 'zod';

/** Derived server-side, so the UI never re-implements the status precedence. */
export const invitationStatusSchema = z.enum(['pending', 'accepted', 'revoked', 'expired']);
export type InvitationStatus = z.infer<typeof invitationStatusSchema>;

/** Owner-only, so the invitee address and issuer are shown in full: this is the audit trail. */
export const invitationSummarySchema = z.object({
  id: z.string(),
  email: z.string().email(),
  invitedBy: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
  revokedAt: z.string().nullable(),
  redeemedAt: z.string().nullable(),
  status: invitationStatusSchema,
  note: z.string().nullable(),
});
export type InvitationSummary = z.infer<typeof invitationSummarySchema>;

export const createInvitationRequestSchema = z.object({
  // 254 is the RFC 5321 maximum length of an email address.
  email: z.string().email().max(254),
  note: z.string().max(200).optional(),
});
