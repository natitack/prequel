/**
 * Shared better-auth Playwright route mocks for the SPA apps. Fakes `/api/auth/*` at the browser
 * boundary, so a signed-out or signed-in shell renders with no backend.
 */

const DAY_MS = 86_400_000;

export function buildSession({
  email = 'owner@example.com',
  name = 'Owner',
  userId = 'user_owner',
  now = new Date(),
} = {}) {
  const iso = (d) => d.toISOString();
  const future = new Date(now.getTime() + 7 * DAY_MS);
  return {
    session: {
      id: 'sess_mock',
      userId,
      token: 'mock',
      expiresAt: iso(future),
      createdAt: iso(now),
      updatedAt: iso(now),
      ipAddress: '',
      userAgent: '',
    },
    user: {
      id: userId,
      email,
      name,
      emailVerified: true,
      image: null,
      createdAt: iso(now),
      updatedAt: iso(now),
    },
  };
}

/** Installs browser-boundary mocks for the `/api/auth/*` routes. `session: null` is signed out. */
export async function installAuthMocks(
  page,
  {
    // Typed here, not by the default: a bare `null` default narrows a .ts caller's `session`.
    session = /** @type {ReturnType<typeof buildSession> | null} */ (null),
    passkeys = [],
    config,
  } = {}
) {
  const json = (route, obj) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(obj) });

  await page.route('**/api/auth/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.endsWith('/get-session')) return json(route, session);
    // better-auth passkey list must be an array (PasskeyManager reads result.data).
    if (p.endsWith('/list-user-passkeys')) return json(route, passkeys);
    if (config && p.endsWith('/config')) return json(route, config);
    return json(route, {});
  });
}
