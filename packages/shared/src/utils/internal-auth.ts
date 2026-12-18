/** Gateway-token auth: shared-secret signing and validation over `X-Gateway-Secret`. */

import type { UserContext, GatewayAuthInfo } from '../types/auth.js';
import { userContextSchema } from '../schemas/auth.js';
import { IDENTITY_SIGNATURE_HEADER } from './identity-signing.js';

// The casts below exist for the wide tsconfig, whose lib.dom `SubtleCrypto` lacks timingSafeEqual.
// They erase at emit, so the build output is unchanged.
type WorkersSubtleCrypto = SubtleCrypto & {
  timingSafeEqual(a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView): boolean;
};

/** Constant-time string comparison, so a mismatch does not leak its position through timing. */
export function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBuf = encoder.encode(a);
  const bBuf = encoder.encode(b);
  if (aBuf.byteLength !== bBuf.byteLength) return false;

  if (typeof (crypto.subtle as WorkersSubtleCrypto).timingSafeEqual === 'function') {
    return (crypto.subtle as WorkersSubtleCrypto).timingSafeEqual(aBuf, bBuf);
  }

  let result = 0;
  for (let i = 0; i < aBuf.byteLength; i++) {
    result |= aBuf[i] ^ bBuf[i];
  }
  return result === 0;
}

/** Sign a request with gateway token headers. Synchronous: the body is neither read nor hashed. */
export function signGatewayRequest(
  request: Request,
  gatewaySecret: string,
  workerId: string,
  userContext?: UserContext,
  identitySignature?: string
): Request {
  const headers = new Headers(request.headers);
  // Signing vouches for these, so one the inbound request carried never passes through.
  headers.delete('X-User-Context');
  headers.delete(IDENTITY_SIGNATURE_HEADER);
  headers.set('X-Gateway-Secret', gatewaySecret);
  headers.set('X-Gateway-Worker-Id', workerId);

  if (userContext) {
    headers.set('X-User-Context', btoa(JSON.stringify(userContext)));
  }
  if (identitySignature) headers.set(IDENTITY_SIGNATURE_HEADER, identitySignature);

  const traceId = request.headers.get('X-Trace-Id');
  if (traceId) headers.set('X-Trace-Id', traceId);
  const spanId = request.headers.get('X-Span-Id');
  if (spanId) headers.set('X-Span-Id', spanId);

  return new Request(request.url, {
    method: request.method,
    headers,
    body: request.body,
    // @ts-expect-error — duplex is required for streaming bodies in undici/Workers
    duplex: request.body ? 'half' : undefined,
  });
}

export function validateGatewayRequest(
  request: Request,
  gatewaySecret: string
): {
  valid: boolean;
  error?: string;
  authInfo?: GatewayAuthInfo;
} {
  const secret = request.headers.get('X-Gateway-Secret');
  if (!secret) {
    return { valid: false, error: 'Missing X-Gateway-Secret header' };
  }

  if (!timingSafeEqual(secret, gatewaySecret)) {
    return { valid: false, error: 'Invalid gateway secret' };
  }

  const workerId = request.headers.get('X-Gateway-Worker-Id') || 'unknown';

  // X-User-Context: an absent header stays valid, for service calls with no user behind them.
  // A present but malformed value fails closed: passing it on as undefined would leave each
  // downstream worker to decide what an unreadable identity means.
  let userContext: UserContext | undefined;
  const userContextHeader = request.headers.get('X-User-Context');
  if (userContextHeader !== null) {
    let decoded: unknown;
    try {
      decoded = JSON.parse(atob(userContextHeader));
    } catch {
      return { valid: false, error: 'Malformed X-User-Context header' };
    }
    const parsed = userContextSchema.safeParse(decoded);
    if (!parsed.success) {
      return { valid: false, error: 'Invalid X-User-Context header' };
    }
    userContext = parsed.data as UserContext;
  }

  return {
    valid: true,
    authInfo: {
      workerId,
      timestamp: new Date().toISOString(),
      userContext,
    },
  };
}
