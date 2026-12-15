/** Whether an address may sign in to a realm, shared by the `before` hook and the senders. */

import { isEmailInvited, normalizeEmail } from './store.js';

export interface SignInPolicyInput {
  realm: string;
  database: D1Database;
  owners: readonly string[];
  /** The sign-in policy. There is no open mode: no product may sign up openly. */
  mode: 'allowlist' | 'invite-only';
}

/** Both verdicts are cached, so spraying unknown addresses cannot force a D1 read per request. */
const VERDICT_TTL_MS = 10_000;
const MAX_CACHE_ENTRIES = 500;
const verdicts = new Map<string, { allowed: boolean; expiresAt: number }>();

export function invalidateSignInVerdict(realm: string, email: string): void {
  verdicts.delete(`${realm}:${normalizeEmail(email)}`);
}

export function resetSignInVerdictCache(): void {
  verdicts.clear();
}

export async function isSignInAuthorized(
  policy: SignInPolicyInput,
  rawEmail: string,
  now: Date = new Date()
): Promise<boolean> {
  const email = normalizeEmail(rawEmail);
  if (!email) return false;

  const isOwner = policy.owners.includes(email);

  if (policy.mode !== 'invite-only') return isOwner;

  const key = `${policy.realm}:${email}`;
  const cached = verdicts.get(key);
  if (cached && cached.expiresAt > now.getTime()) return cached.allowed;

  let invited: boolean;
  try {
    // Not short-circuited by `isOwner`: owners and non-owners take one path, so timing is equal.
    invited = await isEmailInvited(policy.database, email, now);
  } catch {
    return isOwner;
  }

  const allowed = isOwner || invited;
  if (verdicts.size >= MAX_CACHE_ENTRIES) verdicts.clear();
  verdicts.set(key, { allowed, expiresAt: now.getTime() + VERDICT_TTL_MS });
  return allowed;
}

/** Dropped, not refused, so a response never reveals invitee membership. */
export const SILENT_DROP_PATHS: ReadonlySet<string> = new Set([
  '/sign-in/magic-link',
  '/email-otp/send-verification-otp',
]);
