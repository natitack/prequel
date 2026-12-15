/**
 * @workers/client-runtime/auth-ui — shared, plug-and-play auth UI containers.
 *
 * Auth-client-coupled React containers (they call better-auth), composed from
 * `@workers/react-ui` presentational primitives. Kept out of react-ui, which is
 * dependency-closed and must not import better-auth.
 */

export { PasskeyManager } from './PasskeyManager.js';
export type { PasskeyManagerProps } from './PasskeyManager.js';
export { SignOutButton } from './SignOutButton.js';
export type { SignOutButtonProps } from './SignOutButton.js';
export { AccountPanel } from './AccountPanel.js';
export type { AccountPanelProps } from './AccountPanel.js';
export { SignIn } from './SignIn.js';
export type { SignInProps } from './SignIn.js';
export { useAuthConfig, resetAuthConfigCache } from './use-auth-config.js';
export type { UseAuthConfigResult } from './use-auth-config.js';
export type {
  PasskeyRecord,
  PasskeyClient,
  AuthMethod,
  AuthConfigDescriptor,
  SignInClient,
  SignOutClient,
} from './types.js';
