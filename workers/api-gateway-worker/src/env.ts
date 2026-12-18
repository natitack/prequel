import type {
  ServiceAuthEnv,
  ServiceAuthVariables,
  UserContext,
  TracingVariables,
  LoggingVariables,
  DebugAuthVariables,
  DebugAuthEnv,
  FlagReader,
} from '@workers/shared';
import type { RateLimitCounter } from './rate-limit-counter.js';

export interface Env extends ServiceAuthEnv, DebugAuthEnv {
  NOTES_WORKER: Fetcher;

  PREFERENCES_KV: KVNamespace;
  // Optional: the maintenance gate and flag reader fail open without it.
  CONTROL_KV?: KVNamespace;
  RATE_LIMITER: DurableObjectNamespace<RateLimitCounter>;

  // A realm binding is optional here: a missing one is a per-product 503, not a boot failure.
  AUTH_DB_NOTES?: D1Database;
  // Without it, email sign-in is refused and the owner uses `pnpm run deploy -- --bootstrap`.
  EMAIL?: SendEmail;
  EMAIL_FROM?: string;
  E2E_TEST_SECRET?: string;
  BETTER_AUTH_SECRET?: string;

  NOTES_OWNER_EMAILS?: string;

  // An undefined `ENVIRONMENT` would set secure cookies and break localhost.
  ENVIRONMENT: string;

  DEV_SLOT?: string;

  STACK_PUBLIC_BASE?: string;

  ALLOWED_ORIGINS?: string;

  OWNER_BOOTSTRAP?: string;
}

import type { ProductManifest } from '@workers/product-manifest';

export type AppVariables = ServiceAuthVariables &
  TracingVariables &
  LoggingVariables &
  DebugAuthVariables & {
    userContext?: UserContext;
    product: ProductManifest;
    flags: FlagReader;
  };
