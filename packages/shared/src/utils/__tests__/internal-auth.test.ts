/**
 * Tests for gateway token authentication utilities
 */

import { describe, it, expect } from 'vitest';
import { timingSafeEqual, signGatewayRequest, validateGatewayRequest } from '../internal-auth.js';
import { IDENTITY_SIGNATURE_HEADER } from '../identity-signing.js';
import type { UserContext } from '../../types/auth.js';

describe('timingSafeEqual', () => {
  it('should return true for equal strings', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
  });

  it('should return false for different strings', () => {
    expect(timingSafeEqual('abc', 'def')).toBe(false);
  });

  it('should return false for different lengths', () => {
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
  });

  it('should return true for empty strings', () => {
    expect(timingSafeEqual('', '')).toBe(true);
  });

  it('should return false for empty vs non-empty', () => {
    expect(timingSafeEqual('', 'a')).toBe(false);
  });
});

describe('signGatewayRequest', () => {
  it('should add gateway auth headers', () => {
    const request = new Request('https://example.com/path');
    const signed = signGatewayRequest(request, 'my-secret', 'worker-1');

    expect(signed.headers.get('X-Gateway-Secret')).toBe('my-secret');
    expect(signed.headers.get('X-Gateway-Worker-Id')).toBe('worker-1');
  });

  it('should preserve original URL and method', () => {
    const request = new Request('https://example.com/path?a=1', { method: 'POST', body: '{}' });
    const signed = signGatewayRequest(request, 'secret', 'worker-1');

    expect(signed.url).toBe('https://example.com/path?a=1');
    expect(signed.method).toBe('POST');
  });

  it('should propagate user context when provided', () => {
    const request = new Request('https://example.com/path');
    const userContext: UserContext = {
      userId: 'user123',
      email: 'test@example.com',
      permissions: ['pages:read'],
      authenticatedAt: new Date().toISOString(),
    };

    const signed = signGatewayRequest(request, 'secret', 'worker-1', userContext);
    const header = signed.headers.get('X-User-Context');
    expect(header).toBeTruthy();
    expect(JSON.parse(atob(header!))).toEqual(userContext);
  });

  it('should not add user context header when not provided', () => {
    const request = new Request('https://example.com/path');
    const signed = signGatewayRequest(request, 'secret', 'worker-1');
    expect(signed.headers.get('X-User-Context')).toBeNull();
  });

  it('should drop an inbound identity rather than sign it', () => {
    const request = new Request('https://example.com/path', {
      headers: { 'X-User-Context': 'forged', [IDENTITY_SIGNATURE_HEADER]: 'forged' },
    });
    const signed = signGatewayRequest(request, 'secret', 'worker-1');
    expect(signed.headers.get('X-User-Context')).toBeNull();
    expect(signed.headers.get(IDENTITY_SIGNATURE_HEADER)).toBeNull();
  });

  it('should preserve trace headers', () => {
    const request = new Request('https://example.com/path', {
      headers: {
        'X-Trace-Id': 'trace-123',
        'X-Span-Id': 'span-456',
      },
    });
    const signed = signGatewayRequest(request, 'secret', 'worker-1');

    expect(signed.headers.get('X-Trace-Id')).toBe('trace-123');
    expect(signed.headers.get('X-Span-Id')).toBe('span-456');
  });
});

describe('validateGatewayRequest', () => {
  it('should validate correctly signed request', () => {
    const request = new Request('https://example.com/test');
    const signed = signGatewayRequest(request, 'secret', 'worker-1');

    const result = validateGatewayRequest(signed, 'secret');

    expect(result.valid).toBe(true);
    expect(result.authInfo?.workerId).toBe('worker-1');
  });

  it('should reject request with missing header', () => {
    const request = new Request('https://example.com/test');
    const result = validateGatewayRequest(request, 'secret');

    expect(result.valid).toBe(false);
    expect(result.error).toContain('Missing');
  });

  it('should reject request with wrong secret', () => {
    const request = new Request('https://example.com/test');
    const signed = signGatewayRequest(request, 'secret', 'worker-1');

    const result = validateGatewayRequest(signed, 'wrong-secret');

    expect(result.valid).toBe(false);
    expect(result.error).toContain('Invalid');
  });

  it('should extract user context from header', () => {
    const userContext: UserContext = {
      userId: 'user123',
      email: 'test@example.com',
      permissions: ['pages:read'],
      authenticatedAt: new Date().toISOString(),
    };

    const request = new Request('https://example.com/test');
    const signed = signGatewayRequest(request, 'secret', 'worker-1', userContext);

    const result = validateGatewayRequest(signed, 'secret');

    expect(result.valid).toBe(true);
    expect(result.authInfo?.userContext).toEqual(userContext);
  });

  it('fails closed on an unparseable user context', () => {
    // A malformed identity header is a 401, never an undefined `userContext`.
    const request = new Request('https://example.com/test', {
      headers: {
        'X-Gateway-Secret': 'secret',
        'X-Gateway-Worker-Id': 'worker-1',
        'X-User-Context': 'invalid-base64!!!',
      },
    });

    const result = validateGatewayRequest(request, 'secret');

    expect(result.valid).toBe(false);
    expect(result.error).toBe('Malformed X-User-Context header');
  });

  it('fails closed on a well-formed but structurally invalid user context', () => {
    // Valid base64 of valid JSON that is not a UserContext. Before the schema
    // this was accepted verbatim and propagated onto c.var.userContext.
    const request = new Request('https://example.com/test', {
      headers: {
        'X-Gateway-Secret': 'secret',
        'X-Gateway-Worker-Id': 'worker-1',
        'X-User-Context': btoa(JSON.stringify({ userId: 'u1' })),
      },
    });

    const result = validateGatewayRequest(request, 'secret');

    expect(result.valid).toBe(false);
    expect(result.error).toBe('Invalid X-User-Context header');
  });

  it('ACCEPTS the anonymous context (empty email, no authenticatedAt)', () => {
    // Anonymous contexts carry an empty email, so the schema must accept one.
    const request = new Request('https://example.com/test', {
      headers: {
        'X-Gateway-Secret': 'secret',
        'X-Gateway-Worker-Id': 'worker-1',
        'X-User-Context': btoa(
          JSON.stringify({
            userId: 'anonymous',
            email: '',
            permissions: [],
            tenantId: '00000000-0000-0000-0000-000000000001',
          })
        ),
      },
    });

    const result = validateGatewayRequest(request, 'secret');

    expect(result.valid).toBe(true);
    expect(result.authInfo?.userContext?.userId).toBe('anonymous');
    expect(result.authInfo?.userContext?.email).toBe('');
  });

  it('stays valid when the header is ABSENT (service-to-service with no user)', () => {
    // signGatewayRequest omits X-User-Context entirely for calls with no user
    // behind them, such as a queue consumer calling a sibling worker.
    // Absent must remain distinct from malformed.
    const request = new Request('https://example.com/test', {
      headers: {
        'X-Gateway-Secret': 'secret',
        'X-Gateway-Worker-Id': 'worker-1',
      },
    });

    const result = validateGatewayRequest(request, 'secret');

    expect(result.valid).toBe(true);
    expect(result.authInfo?.userContext).toBeUndefined();
  });

  it('passes through unknown fields (no lockstep deploy required)', () => {
    const request = new Request('https://example.com/test', {
      headers: {
        'X-Gateway-Secret': 'secret',
        'X-Gateway-Worker-Id': 'worker-1',
        'X-User-Context': btoa(
          JSON.stringify({
            userId: 'u1',
            email: 'a@b.test',
            permissions: [],
            authenticatedAt: '2026-01-01T00:00:00.000Z',
            somethingNewerGatewaysSend: true,
          })
        ),
      },
    });

    const result = validateGatewayRequest(request, 'secret');

    expect(result.valid).toBe(true);
    expect(
      (result.authInfo?.userContext as unknown as Record<string, unknown>)
        .somethingNewerGatewaysSend
    ).toBe(true);
  });

  it('should default workerId to unknown when header missing', () => {
    const request = new Request('https://example.com/test', {
      headers: {
        'X-Gateway-Secret': 'secret',
      },
    });

    const result = validateGatewayRequest(request, 'secret');

    expect(result.valid).toBe(true);
    expect(result.authInfo?.workerId).toBe('unknown');
  });
});
