# Authentication API

Gateway token service-to-service and Better Auth user authentication.

---

## Overview

Two authentication layers:

1. **Gateway Token** — Service-to-service (worker → worker via service bindings)
2. **Better Auth** — User authentication (browser → api-gateway-worker, cookie-based sessions)

See [SECURITY.md](../../../SECURITY.md) for complete security documentation.

---

## Gateway Token Authentication

### Signing Requests

```typescript
import { identitySignatureFor, signGatewayRequest } from '@workers/shared';

const signedRequest = signGatewayRequest(
  originalRequest,
  env.GATEWAY_SECRET,
  env.WORKER_ID,
  userContext, // optional
  // Only where a user context is asserted; `undefined` until a key is deployed.
  await identitySignatureFor(env, originalRequest, env.WORKER_ID, userContext)
);

const response = await env.TARGET_WORKER.fetch(signedRequest);
```

`signGatewayRequest` is synchronous and never reads the body, which is what lets binary uploads and
SSE through. `identitySignatureFor` is the async half and signs only the identity claim: pass the
worker id **being claimed on the wire**, which need not be `env.WORKER_ID`, because a verifier
looks the public key up by what the header says.

A call that asserts no user needs no signature. A worker with no `IDENTITY_PRIVATE_KEY` gets
`undefined` and sends none, which every verifier still accepts, so the gateway secret is what the
trust rests on; see [SECURITY.md](../../../SECURITY.md#service-to-service-authentication).

### Validating Requests

```typescript
import { validateGatewayRequest } from '@workers/shared';

const result = validateGatewayRequest(request, env.GATEWAY_SECRET);

if (!result.valid) {
  return new Response(result.error, { status: 403 });
}

const { workerId, userContext } = result.authInfo;
```

### Middleware

```typescript
import { requireServiceAuth } from '@workers/shared';

// Apply to all routes — validates X-Gateway-Secret header
app.use('*', requireServiceAuth());
```

### Constant-Time Comparison

```typescript
import { timingSafeEqual } from '@workers/shared';

// Prevents timing attacks on secret comparisons
const isValid = timingSafeEqual(providedSecret, expectedSecret);
```

---

## Better Auth User Authentication

### Protecting Routes

User sessions are checked by api-gateway-worker alone, so the middleware lives
there, not in this package: `requireUserAuth(getSession)` in
`workers/api-gateway-worker/src/middleware/user-auth.ts` takes a required
`SessionChecker` — `(headers: Headers) => Promise<Session | null>`, Better Auth's
`auth.api.getSession` bound to the realm the request resolved to — because auth
is database-per-realm. `src/middleware.ts` binds it per origin and exports the
no-argument `requireAuth()` wrapper that routes mount:

```typescript
import { requireAuth } from './middleware.js';

app.get('/protected', requireAuth(), handler);
```

---

## Types

### ServiceAuthEnv

```typescript
interface ServiceAuthEnv {
  GATEWAY_SECRET: string; // Shared secret for gateway token validation
  WORKER_ID: string; // Unique identifier for this worker
}
```

### UserContext

```typescript
interface UserContext {
  userId: string;
  email: string;
  permissions: string[]; // empty for every session: no product grants any
  authenticatedAt: string; // ISO timestamp
}
```

### GatewayAuthInfo

```typescript
interface GatewayAuthInfo {
  workerId: string; // Worker that made the request
  timestamp: string; // ISO timestamp
  userContext?: UserContext; // Propagated user context
}
```

---

## Headers

| Header                     | Purpose                                              |
| -------------------------- | ---------------------------------------------------- |
| `X-Gateway-Secret`         | Shared secret (constant-time compared)               |
| `X-Gateway-Worker-Id`      | The caller's claimed id                              |
| `X-User-Context`           | Base64-encoded JSON UserContext                      |
| `X-User-Context-Signature` | Ed25519 over the claim and the request it arrived on |
| `X-Trace-Id`               | Distributed tracing (preserved)                      |
| `X-Span-Id`                | Distributed tracing (preserved)                      |

---

## Test Helpers

```typescript
import { createGatewayTestRequest, TEST_GATEWAY_SECRET } from '@workers/shared';

// Create an authenticated test request
const request = createGatewayTestRequest('http://localhost/endpoint', 'GET', 'test-worker');

// The worker checks the request against the secret it was signed with
const env = { GATEWAY_SECRET: TEST_GATEWAY_SECRET, WORKER_ID: 'test-worker', MY_KV: mockKv };

const response = await worker.fetch(request, env);
```

---

## See Also

- [SECURITY.md](../../../SECURITY.md) — Complete security documentation
- [README.md](../README.md) — Full export reference
