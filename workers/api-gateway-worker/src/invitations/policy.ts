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

async function readVerdict(
  policy: SignInPolicyInput,
  email: string,
  now: Date
): Promise<{ allowed: boolean; fromStore: boolean }> {
  const isOwner = policy.owners.includes(email);
  if (policy.mode !== 'invite-only') return { allowed: isOwner, fromStore: false };
  try {
    // Not short-circuited by `isOwner`: owners and non-owners take one path, so timing is equal.
    const invited = await isEmailInvited(policy.database, email, now);
    return { allowed: isOwner || invited, fromStore: true };
  } catch {
    return { allowed: isOwner, fromStore: false };
  }
}

/** Uncached, for session creation: a cached yes would outlive a revocation. */
export async function isSignInAuthorizedNow(
  policy: SignInPolicyInput,
  rawEmail: string,
  now: Date = new Date()
): Promise<boolean> {
  return (await readVerdict(policy, normalizeEmail(rawEmail), now)).allowed;
}

export async function isSignInAuthorized(
  policy: SignInPolicyInput,
  rawEmail: string,
  now: Date = new Date()
): Promise<boolean> {
  const email = normalizeEmail(rawEmail);
  if (!email) return false;

  const key = `${policy.realm}:${email}`;
  const cached = verdicts.get(key);
  if (cached && cached.expiresAt > now.getTime()) return cached.allowed;

  const { allowed, fromStore } = await readVerdict(policy, email, now);
  if (!fromStore) return allowed;

  if (verdicts.size >= MAX_CACHE_ENTRIES) verdicts.clear();
  verdicts.set(key, { allowed, expiresAt: now.getTime() + VERDICT_TTL_MS });
  return allowed;
}

/** Dropped, not refused, so a response never reveals invitee membership. */
export const SILENT_DROP_PATHS: ReadonlySet<string> = new Set([
  '/sign-in/magic-link',
  '/email-otp/send-verification-otp',
]);
