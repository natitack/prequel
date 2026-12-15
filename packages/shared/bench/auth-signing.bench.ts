import { describe, test } from 'vitest';
import { signGatewayRequest, validateGatewayRequest } from '../src/utils/internal-auth.js';

// ============================================================================
// Gateway Token Signing & Validation
// ============================================================================

describe('Gateway token operations', () => {
  const secret = 'test-gateway-secret-for-benchmarking';
  const workerId = 'api-gateway-worker';

  const baseRequest = new Request('https://stub/admin/pages', {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });

  // `as Request`: the wide (lint) tsconfig's graph merges lib.dom's Request into
  // workers-types', which leaves `clone()`'s return type unresolvable. Erased at
  // runtime.
  test('sign and validate', async ({ bench }) => {
    await bench.compare(
      bench('signGatewayRequest', () => {
        signGatewayRequest(baseRequest.clone() as Request, secret, workerId);
      }),
      bench('validateGatewayRequest (valid)', () => {
        const signed = signGatewayRequest(baseRequest.clone() as Request, secret, workerId);
        validateGatewayRequest(signed, secret);
      }),
      bench('validateGatewayRequest (invalid — wrong secret)', () => {
        const signed = signGatewayRequest(baseRequest.clone() as Request, secret, workerId);
        validateGatewayRequest(signed, 'wrong-secret');
      })
    );
  });
});
