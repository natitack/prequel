/**
 * @workers/client-runtime/test-kit: what the SPA suites' setup files and render helpers repeat.
 * It imports vitest and Testing Library, so nothing under `src/` may import it.
 */
// Lives in react-ui's `test-setup`, which react-ui's own suites can import and this kit cannot.
export {
  installMatchMedia,
  type MatchMediaController,
  type MediaMatcher,
} from '@workers/react-ui/test-setup';
export {
  createAuthClientMock,
  createUseSessionMock,
  resetUseSessionMock,
  sessionPending,
  signedIn,
  signedOut,
  type AuthClientMockOptions,
  type MockSessionData,
  type MockSessionState,
} from './session.js';
export {
  createTestQueryClient,
  renderHookWithProviders,
  renderWithProviders,
  type RenderHookWithProvidersOptions,
  type RenderWithProvidersOptions,
} from './render.js';
export { installSpaTestSetup, type SpaTestSetupOptions } from './setup.js';
