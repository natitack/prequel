import { describe, it, expect } from 'vitest';
import { redactSensitiveHeaders } from '../../src/utils/debug-endpoints.js';

describe('redactSensitiveHeaders', () => {
  it('redacts sensitive headers and passes through the rest', () => {
    const headers = new Headers({
      'X-Custom-Header': 'visible',
      'X-Gateway-Secret': 'hunter2',
      Authorization: 'Bearer abc',
      'X-Api-Key': 'k',
      'Content-Type': 'application/json',
    });
    const out = redactSensitiveHeaders(headers);
    expect(out['x-custom-header']).toBe('visible');
    expect(out['content-type']).toBe('application/json');
    expect(out['x-gateway-secret']).toBe('[REDACTED]');
    expect(out['authorization']).toBe('[REDACTED]');
    expect(out['x-api-key']).toBe('[REDACTED]');
  });

  it('returns an empty object for no headers', () => {
    expect(redactSensitiveHeaders(new Headers())).toEqual({});
  });
});
