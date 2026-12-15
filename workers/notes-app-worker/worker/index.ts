/**
 * The Notes SPA: serves the app from `ASSETS` and proxies /api/* to the gateway, stamping
 * `X-Forwarded-Host` so the gateway picks this origin's Better Auth instance and route groups.
 * Access is enforced at the gateway, not here.
 */
import { createSpaHost, forwardedHostStrategy, type SpaHostEnv } from '@workers/spa-host';

interface Env extends SpaHostEnv {
  WORKER_ID: string;
}

export default createSpaHost<Env>({
  workerId: 'notes-app-worker',
  headerStrategy: forwardedHostStrategy(),
});
