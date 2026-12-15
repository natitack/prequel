/** Test helpers for service authentication: authenticated requests for Vitest. */

import { signGatewayRequest } from './internal-auth.js';
import type { UserContext } from '../types/auth.js';

export const TEST_GATEWAY_SECRET = 'test-gateway-secret';

/** A request carrying gateway token headers, for calling a worker's `fetch` in tests. */
export function createGatewayTestRequest(
  url: string,
  method: string = 'GET',
  workerId: string = 'test-worker',
  body?: string,
  userContext?: UserContext
): Request {
  const headers: HeadersInit = {};

  if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
    headers['Content-Type'] = 'application/json';
  }

  const request = new Request(url, { method, body, headers });
  return signGatewayRequest(request, TEST_GATEWAY_SECRET, workerId, userContext);
}
