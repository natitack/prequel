/**
 * Characterizes the `X-User-Context` wire format: base64 of the `JSON.stringify`-ed context.
 * `signGatewayRequest` encodes it and `validateGatewayRequest` decodes it.
 */

import { describe, it, expect } from 'vitest';
import { signGatewayRequest, validateGatewayRequest, type UserContext } from '../../index.js';

describe('Characterization: UserContext propagation via X-User-Context', () => {
  const secret = 'test-secret-for-characterization';
  const workerId = 'api-gateway-worker';

  describe('Encoding format', () => {
    it('encodes UserContext as base64-encoded JSON in X-User-Context header', () => {
      const userContext: UserContext = {
        userId: 'user-123',
        email: 'test@example.com',
        permissions: ['pages:admin', 'zoning:read'],
        authenticatedAt: '2026-01-01T00:00:00.000Z',
      };

      const request = new Request('http://localhost/admin/pages');
      const signed = signGatewayRequest(request, secret, workerId, userContext);

      const header = signed.headers.get('X-User-Context');
      expect(header).toBeTruthy();

      const decoded = atob(header!);
      const parsed = JSON.parse(decoded);
      expect(parsed).toBeDefined();
    });

    it('base64 decodes to JSON with userId, email, permissions, authenticatedAt fields', () => {
      const userContext: UserContext = {
        userId: 'user-456',
        email: 'user@example.com',
        permissions: ['zoning:read', 'geocoding:read'],
        authenticatedAt: '2026-03-01T12:00:00.000Z',
      };

      const request = new Request('http://localhost/pages');
      const signed = signGatewayRequest(request, secret, workerId, userContext);

      const header = signed.headers.get('X-User-Context');
      const parsed = JSON.parse(atob(header!));

      expect(parsed.userId).toBe('user-456');
      expect(parsed.email).toBe('user@example.com');
      expect(parsed.permissions).toEqual(['zoning:read', 'geocoding:read']);
      expect(parsed.authenticatedAt).toBe('2026-03-01T12:00:00.000Z');
    });

    it('permissions in X-User-Context use resource:action format', () => {
      const userContext: UserContext = {
        userId: 'user-789',
        email: 'admin@example.com',
        permissions: ['pages:admin', 'zoning:read', 'geocoding:read'],
        authenticatedAt: '2026-01-01T00:00:00.000Z',
      };

      const request = new Request('http://localhost/admin/pages');
      const signed = signGatewayRequest(request, secret, workerId, userContext);

      const header = signed.headers.get('X-User-Context');
      const parsed = JSON.parse(atob(header!));

      // Post-migration format: resource:action (e.g., "pages:admin")
      expect(parsed.permissions).toContain('pages:admin');
      expect(parsed.permissions).toContain('zoning:read');
    });
  });

  describe('Round-trip fidelity', () => {
    it('UserContext survives sign → validate round trip with all fields intact', () => {
      const userContext: UserContext = {
        userId: 'user-roundtrip',
        email: 'roundtrip@example.com',
        permissions: ['pages:admin', 'zoning:read'],
        authenticatedAt: '2026-02-15T08:30:00.000Z',
      };

      const request = new Request('http://localhost/admin/pages');
      const signed = signGatewayRequest(request, secret, workerId, userContext);

      const result = validateGatewayRequest(signed, secret);

      expect(result.valid).toBe(true);
      expect(result.authInfo?.userContext).toEqual(userContext);
    });

    it('UserContext with empty permissions survives round trip', () => {
      const userContext: UserContext = {
        userId: 'user-empty-perms',
        email: 'empty@example.com',
        permissions: [],
        authenticatedAt: '2026-01-01T00:00:00.000Z',
      };

      const request = new Request('http://localhost/pages');
      const signed = signGatewayRequest(request, secret, workerId, userContext);

      const result = validateGatewayRequest(signed, secret);

      expect(result.valid).toBe(true);
      expect(result.authInfo?.userContext?.permissions).toEqual([]);
    });
  });

  describe('Decoding behavior', () => {
    it('rejects a malformed X-User-Context (behaviour deliberately changed)', () => {
      // Malformed identity fails closed: an open layer would hand the owner `undefined`.
      // The absent header stays permissive; see internal-auth.test.ts.
      const request = new Request('http://localhost/pages');
      const signed = signGatewayRequest(request, secret, workerId);

      const headers = new Headers(signed.headers);
      headers.set('X-User-Context', 'not-valid-base64!!!');
      const tampered = new Request(signed.url, {
        method: signed.method,
        headers,
      });

      const result = validateGatewayRequest(tampered, secret);

      expect(result.valid).toBe(false);
      expect(result.authInfo).toBeUndefined();
    });
  });
});
