import { describe, expect, it } from 'vitest';
import { signCookieValue } from '../src/session-mint.js';

describe('signCookieValue', () => {
  it('is the token, a dot and the base64 HMAC-SHA256 of the token alone, as Better Auth reads it', async () => {
    // Computed with node:crypto's createHmac('sha256', 'test-secret').update('token-123').
    expect(await signCookieValue('token-123', 'test-secret')).toBe(
      'token-123.La7K+LlSqE/Xd5pC1a1C016ANObCN81HRTy5rQEokOs='
    );
  });
});
