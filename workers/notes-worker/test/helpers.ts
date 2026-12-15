import { exports } from 'cloudflare:workers';
import { createGatewayTestRequest, type UserContext } from '@workers/shared';

/** A minimal but real UserContext, as the gateway mints one. */
export function userContext(userId: string): UserContext {
  return {
    userId,
    email: `${userId}@example.com`,
    permissions: [],
    authenticatedAt: new Date(0).toISOString(),
  };
}

export const ALICE = userContext('user_alice');
export const BOB = userContext('user_bob');

/** A gateway-signed request acting as `as` (Alice unless named; `null` sends no user). */
export function call(
  path: string,
  init: { method?: string; body?: unknown; as?: UserContext | null } = {}
): Promise<Response> {
  const as = init.as === undefined ? ALICE : init.as;
  const request = createGatewayTestRequest(
    `http://localhost${path}`,
    init.method ?? 'GET',
    'api-gateway-worker',
    init.body === undefined ? undefined : JSON.stringify(init.body),
    as ?? undefined
  );
  return exports.default.fetch(request);
}
