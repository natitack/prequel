# @workers/client-runtime

The shared **stateful browser runtime** for the SPA clients. This is where
cross-client behaviour lives when it is not presentational — the auth client,
the app-config/feature-flag hooks, the sign-in and passkey UI, and the small
fetch/SSE helpers every client needs.

The split is deliberate:

| Package                   | Owns                                                             |
| ------------------------- | ---------------------------------------------------------------- |
| `@workers/react-ui`       | Presentation — components, the OKLCH theme engine, design tokens |
| `@workers/client-runtime` | State and I/O — auth client, config/flags, fetch + SSE, auth UI  |
| `@workers/spa-host`       | The **server** side: hosting, proxying, maintenance              |

Consumed by every SPA worker; in this repository that is `notes-app-worker`.

**Source-first — no build step.** Every `exports` entry points at TypeScript
source, and the Vite apps compile it themselves. Do not add a `dist` build, and
do not import it from Workers/Node runtime code.

---

## Exports

| Subpath                                      | Provides                                                                                                 |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `@workers/client-runtime`                    | Re-exports `./auth` + `./config` — the common case                                                       |
| `@workers/client-runtime/auth`               | `createAppAuthClient`, `AppAuthClient`, `useRerunGuards`                                                 |
| `@workers/client-runtime/config`             | `useConfig`, `useFlags`, `useFlag`, `resetAppConfigCache`, `AppConfig`                                   |
| `@workers/client-runtime/auth-ui`            | `SignIn`, `PasskeyManager`, `SignOutButton`, `AccountPanel`, `useAuthConfig`, `resetAuthConfigCache`     |
| `@workers/client-runtime/router`             | `SessionGate`, `createAuthGuards`, `pendingAuthContext`, `AuthRouterContext`, `createSettingsLink`       |
| `@workers/client-runtime/api`                | `requestJson`, `requestEmpty`, `requestBlob`, `ApiError`, `Parser`, `queryRetry`, `is*` predicates       |
| `@workers/client-runtime/sse`                | `streamSseEvents`                                                                                        |
| `@workers/client-runtime/errors`             | `reportClientError`, `ClientErrorReport`                                                                 |
| `@workers/client-runtime/test-kit`           | `installSpaTestSetup`, `createUseSessionMock`, `createAuthClientMock`, `renderWithProviders`, and others |
| `@workers/client-runtime/styles/auth-ui.css` | Styles for the auth UI                                                                                   |

The root entry is not everything: `auth-ui`, `router`, `api`, `sse` and `errors`
are separate subpaths on purpose, so a client that does not render a sign-in
screen does not pull the auth UI into its bundle.

---

## `<SignIn>` is manifest-driven

Every product's login screen is this one component. It does not take a
per-product configuration; it fetches `GET /auth/config` and self-configures
from the `authDescriptor` the gateway derives from the product manifest —
`{ realm, productName, methods, signInMode }` (the wire also carries the constants
`allowRegistration: false` and `ownerRestricted: true` for already-installed
bundles). It has no registration path: no product may sign up openly.

That is what makes adding a product a manifest change rather than a new login
page. If a product's sign-in behaviour looks wrong, the bug is almost always in
its manifest entry or in the gateway's product resolution
(`productContext()`), not here.

```tsx
import { SignIn } from '@workers/client-runtime/auth-ui';
import '@workers/client-runtime/styles/auth-ui.css';

<SignIn />;
```

`PasskeyManager` is the matching account-settings surface: it lists the
signed-in user's passkeys and adds, renames and deletes them.

```tsx
<PasskeyManager auth={authClient} isAuthenticated={!!session} onChange={refetchMe} />
```

- **`title` and `headingLevel` fit it to the page**: the card is headed "Security" at level 3
  unless told otherwise, over a "Passkeys" subhead — which a card titled "Passkeys" leaves out.
- **Every row control names its passkey** — `Rename MacBook`, `Delete MacBook` —
  and a passkey with no name is called by the date it was added.
- **Delete asks first**, in an alert dialog that names the passkey. The only
  passkey cannot be deleted: its button is disabled and the reason is visible
  text the button is described by.
- **Focus is placed after every action**: the name field when a rename starts,
  the row's `Rename` button when it ends, and `Add passkey` after an add or a
  delete. Each result is also announced through a polite status region.
- **Only the first load shows a spinner.** A refetch keeps the rows mounted,
  which is what lets the focused control survive it.
- **Below `sm` a row stacks** — name and date above, actions beneath — so it
  holds at 320px without truncating a name.

`SignOutButton` is the account page's sign-out control: an outline button that
is busy while `auth.signOut()` is in flight. `onSignedOut` fires once the session
has ended, and not when the call fails.

```tsx
<SignOutButton auth={authClient} onSignedOut={() => queryClient.clear()} size="sm" />
```

---

## Auth client

```ts
import { createAppAuthClient } from '@workers/client-runtime/auth';

export const authClient = createAppAuthClient();
```

Returns a Better Auth client (passkey + magic link) at `/api/auth` on the page's
origin. Sessions are cookie-based: the client owns them; never put tokens in
`localStorage`. Which realm the cookie belongs to is decided server-side by the
gateway, from the origin.

---

## Router

`@workers/client-runtime/router` is the TanStack Router plumbing of a
session-gated app. `@tanstack/react-router` is a peer dependency, and this is
the only entry that imports it.

```tsx
// router.tsx
import {
  createAuthGuards,
  pendingAuthContext,
  type AuthRouterContext,
} from '@workers/client-runtime/router';

const guards = createAuthGuards(); // { signedOutTo: '/login', signedInTo: '/' }
const rootRoute = createRootRouteWithContext<AuthRouterContext>()({ component: RootLayout });
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginRoute,
  beforeLoad: guards.redirectSignedIn,
});
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_app',
  component: AppLayout,
  beforeLoad: guards.requireSession,
});
export const router = createRouter({ routeTree, context: pendingAuthContext });

// App.tsx
<SessionGate session={useSession()} router={router} />;
```

- **`SessionGate`** holds a spinner until the session resolves, then mounts
  `RouterProvider` with `{ auth: { session, isPending: false } }` as its context
  and re-runs the guards whenever the session changes (`useRerunGuards`). With
  `signedOut={<LoginForm />}` a signed-out visitor sees that node in place of the
  router, whatever the path, and the router mounts only with a session.
- **`createAuthGuards`** returns the two `beforeLoad` functions. The routes stay
  the app's own `createRoute` calls: see the invariant below.
- **`createSettingsLink(basePath)`** returns the `linkComponent` that
  `SettingsLayout` wants, linking `basePath` and `${basePath}/$section`.

---

## Fetching

```ts
import { ApiError, requestEmpty, requestJson } from '@workers/client-runtime/api';

const list = await requestJson('/api/things', thingListSchema);
await requestEmpty(`/api/things/${id}`, { method: 'DELETE' });
```

Both send cookies, stamp the gateway's CSRF header after the caller's own and
merge the caller's headers. A non-2xx answer throws `ApiError` with the `status`
and, when the body is JSON with a string `error`, that string as `code` (`null`
otherwise). `requestEmpty` is for an answer with no body, such as a 204: it
never reads one. `credentials` is `'include'` unless `init.credentials` names
another mode. `requestBlob` is the same contract for a download, and throws
before it reads the body.

---

## Config and flags

```ts
import { useConfig, useFlag } from '@workers/client-runtime/config';

const { data, isLoading } = useConfig();
const showNewThing = useFlag('new-thing');
```

The config payload is fetched once and cached per app; `resetAppConfigCache()`
exists for tests.

---

## Testing

```bash
pnpm --filter @workers/client-runtime run test
pnpm --filter @workers/client-runtime run test:coverage
```

This package has its own coverage gate in the root pipeline
(`test:client-runtime:coverage`); thresholds live in its vitest config.

### The test kit

`@workers/client-runtime/test-kit` is what the SPA suites share. It builds on
`@workers/react-ui/test-setup`, which holds what react-ui's own suites need too:
`installDomMocks`, `installPortalRoot`, `routeFetch(routes)`, `jsonResponse` and
`mockFetch`. Import those from there.

```ts
// test/setup-react.ts
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import {
  createAuthClientMock,
  createUseSessionMock,
  installSpaTestSetup,
} from '@workers/client-runtime/test-kit';

const mockUseSession = createUseSessionMock();
vi.mock('../src/lib/auth-client', () => ({
  authClient: createAuthClientMock(),
  useSession: mockUseSession,
}));
const mockFetch = installSpaTestSetup({ useSession: mockUseSession });
export { mockFetch, mockUseSession };
```

| Export                                     | Does                                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------------- |
| `createUseSessionMock<TData>()`            | A `useSession` mock, signed out until a test signs it in                              |
| `signedIn(mock, data?)`                    | Signed in as `data`, by default `owner@example.com`, until the test ends              |
| `signedOut(mock)` · `sessionPending(mock)` | Signed out, or waiting on Better Auth, until the test ends                            |
| `resetUseSessionMock(mock)`                | Signed out again; `mockReset` alone leaves it answering `undefined`                   |
| `createAuthClientMock({ passkeys? })`      | The `authClient` object: `signIn`, `signOut` and, unless turned off, `passkey`        |
| `installSpaTestSetup({ useSession? })`     | Browser and `fetch` mocks, plus the `afterEach` that unmounts and resets everything   |
| `renderWithProviders(ui, options)`         | `render` under a fresh `QueryClient`, the app's `theme` and any further `wrapper`     |
| `renderHookWithProviders(hook, options)`   | `renderHook` under the same providers                                                 |
| `createTestQueryClient(defaultOptions?)`   | Retries off, nothing cached; `defaultOptions` replaces either, as a policy test needs |
| `installMatchMedia(matches)`               | A `matchMedia` a test controls: `fireChange(next)` and `restore()`; from react-ui     |

---

## Invariants and gotchas

- **`test-kit` is never imported from `src/`.** It imports vitest and Testing
  Library, which are optional peers no production bundle carries. It is its own
  entry for that reason, like `@workers/react-ui/test-setup`.
- **The `vi.mock` of the auth client stays in each app's setup file.** It is
  hoisted per test file and its path is relative to that file, so the kit shares
  the factories it calls and not the line. A test file that also imports the
  mocked module statically runs the factory before `mockUseSession` exists.
- **The router entry shares guards, not routes.** A route an app does not create
  with its own `createRoute` call loses the inference its typed `Link` and
  `useParams` read, so `createAuthGuards` stops at the `beforeLoad` functions.
- **`createSettingsLink` and the guards do not check their paths.** TanStack
  types `Link` and `redirect` against the app's registered router, which this
  package cannot name, so both are cast loosely inside it. A path the app's
  route tree lacks compiles and leads to the not-found route.
- **Every request is bounded on its signal, through `withTimeout`.** Auth
  requests give up at 15s, API reads at 30s. better-fetch's own `timeout` is
  ignored for a call that brings a signal, and Better Auth's session request
  always does, so that option bounds nothing: without the signal bound, a stalled
  first session request leaves `SessionGate`'s spinner up for good. Where `AbortSignal.any` is missing (Safari before 17.4) a controller joins
  the two, rather than dropping the bound.
- **`SessionGate` with `signedOut` does not invalidate an unmounted router.**
  Re-running its loaders with no session is the request that fallback exists to
  prevent.
- **Reading an `ApiError`'s `code` costs one `response.json()` on a refusal.**
  A refusal with no JSON body still throws with its status and a `null` code.
