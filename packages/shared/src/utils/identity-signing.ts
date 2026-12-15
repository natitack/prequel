/**
 * Signs the identity a worker asserts, with a key only that worker holds: the gateway token says a
 * caller is on the mesh, never which caller, since every worker holds the same one. The signature
 * covers the claim and the request it arrived on, never the body, so streaming and binary uploads
 * pass through unread. SECURITY.md#service-to-service-authentication
 */
import type { UserContext } from '../types/auth.js';

export const IDENTITY_SIGNATURE_HEADER = 'X-User-Context-Signature';

/** How far apart the two clocks may be before a signature is stale. */
export const IDENTITY_SKEW_MS = 60_000;

const ALGORITHM = { name: 'Ed25519' } as const;
const VERSION = 'v1';

/** `userContext` is the header's own bytes, not a re-serialisation. */
export interface IdentityClaim {
  method: string;
  url: string;
  workerId: string;
  userContext: string;
  issuedAt: number;
}

export const toBase64Url = (bytes: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
    return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

// Only the path and query are signed: a service binding's host is the binding's, not the caller's.
function message(claim: IdentityClaim): Uint8Array {
  const { pathname, search } = new URL(claim.url);
  return new TextEncoder().encode(
    [
      VERSION,
      claim.method,
      pathname + search,
      claim.workerId,
      claim.issuedAt,
      claim.userContext,
    ].join('\n')
  );
}

// `importKey` is the expensive half, and a worker signs with one key for its whole life. Only an
// imported key is kept: a pending import settles only in the request that started it.
const keys = new Map<string, CryptoKey | null>();

async function keyFor(material: string, usage: 'sign' | 'verify'): Promise<CryptoKey | null> {
  const id = `${usage}:${material}`;
  const held = keys.get(id);
  if (held !== undefined) return held;
  const bytes = fromBase64Url(material);
  const imported =
    bytes === null
      ? null
      : await crypto.subtle
          .importKey(
            usage === 'sign' ? 'pkcs8' : 'raw',
            bytes as unknown as ArrayBuffer,
            ALGORITHM,
            false,
            [usage]
          )
          .catch(() => null);
  keys.set(id, imported);
  return imported;
}

/** `null` when the key cannot be read. */
export async function signIdentity(
  privateKey: string,
  claim: IdentityClaim
): Promise<string | null> {
  const key = await keyFor(privateKey, 'sign');
  if (key === null) return null;
  const signature = await crypto.subtle.sign(
    ALGORITHM,
    key,
    message(claim) as unknown as BufferSource
  );
  return `${VERSION}.${claim.issuedAt}.${toBase64Url(signature)}`;
}

export type IdentityVerdict = { valid: true } | { valid: false; error: string };

/** Every covered part is taken from the request, not the header, so altering one refuses. */
export async function verifyIdentity(
  publicKeys: Readonly<Record<string, string>>,
  header: string,
  claim: Omit<IdentityClaim, 'issuedAt'>,
  now: number
): Promise<IdentityVerdict> {
  const parts = header.split('.');
  if (parts.length !== 3 || parts[0] !== VERSION)
    return { valid: false, error: `identity signature is not ${VERSION}` };
  const issuedAt = Number(parts[1]);
  if (!Number.isInteger(issuedAt)) return { valid: false, error: 'identity signature has no time' };
  if (Math.abs(now - issuedAt) > IDENTITY_SKEW_MS)
    return { valid: false, error: 'identity signature is outside the allowed skew' };

  const material = publicKeys[claim.workerId];
  if (material === undefined)
    return { valid: false, error: `no identity key for ${claim.workerId}` };
  const key = await keyFor(material, 'verify');
  if (key === null)
    return { valid: false, error: `identity key for ${claim.workerId} is unreadable` };

  const signature = fromBase64Url(parts[2]);
  if (signature === null) return { valid: false, error: 'identity signature is not base64url' };
  const ok = await crypto.subtle.verify(
    ALGORITHM,
    key,
    signature as unknown as BufferSource,
    message({ ...claim, issuedAt }) as unknown as BufferSource
  );
  return ok
    ? { valid: true }
    : { valid: false, error: 'identity signature does not cover this request' };
}

/** `{}` when no keys are deployed yet. */
export function identityKeysOf(raw: string | undefined): Readonly<Record<string, string>> {
  if (raw === undefined || raw.trim() === '') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(
        ([, v]) => typeof v === 'string' && v !== ''
      ) as [string, string][]
    );
  } catch {
    return {};
  }
}

export const claimFor = (
  request: Request,
  workerId: string,
  userContext: UserContext,
  now: number
): IdentityClaim => ({
  method: request.method,
  url: request.url,
  workerId,
  userContext: btoa(JSON.stringify(userContext)),
  issuedAt: now,
});

/**
 * `undefined` when this worker holds no key — every worker until one is deployed, which is why a
 * verifier still accepts an unsigned call.
 */
export async function identitySignatureFor(
  env: { IDENTITY_PRIVATE_KEY?: string },
  request: Request,
  workerId: string,
  userContext: UserContext | undefined,
  now: number = Date.now()
): Promise<string | undefined> {
  if (userContext === undefined || !env.IDENTITY_PRIVATE_KEY) return undefined;
  // The id signed is the one claimed on the wire, which is not always `WORKER_ID`.
  const signed = await signIdentity(
    env.IDENTITY_PRIVATE_KEY,
    claimFor(request, workerId, userContext, now)
  );
  return signed ?? undefined;
}
