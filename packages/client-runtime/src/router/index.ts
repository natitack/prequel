/**
 * @workers/client-runtime/router — the TanStack Router plumbing every
 * session-gated SPA repeats: the session gate, the auth guards and the link
 * `SettingsLayout` navigates with.
 *
 * A separate entry because it is the only one that imports the router.
 */
export { createSettingsLink } from './settings-link.js';
export { SessionGate, type SessionGateProps } from './SessionGate.js';
export {
  createAuthGuards,
  pendingAuthContext,
  settledAuthContext,
  type AuthGuardPaths,
  type AuthGuards,
  type AuthRouterContext,
} from './auth-guards.js';
