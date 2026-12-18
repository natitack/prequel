/**
 * Better Auth factory: one instance per product, built from the manifest.
 * Every realm is single-owner: a session carries a user and nothing else.
 */

import { waitUntil } from 'cloudflare:workers';
import { betterAuth } from 'better-auth';
import { magicLink, emailOTP } from 'better-auth/plugins';
import { createAuthMiddleware, APIError } from 'better-auth/api';
import { passkey } from '@better-auth/passkey';
import {
  getProduct,
  deriveAuthConfig,
  inviteTtlHoursOf,
  realmsInUse,
  authDbBindingName,
  authCookiePrefix,
  parseDevSlot,
  parsePublicBase,
  ENV_NAMES,
  type EnvName,
  type AuthPlugin,
  type ProductManifest,
  type SignInPolicy,
} from '@workers/product-manifest';
import { envRecord } from '@workers/shared';
import type { Env } from './env.js';
import { RealmUnconfiguredError } from './errors.js';
import {
  isSignInAuthorized,
  isSignInAuthorizedNow,
  invalidateSignInVerdict,
  SILENT_DROP_PATHS,
  type SignInPolicyInput,
} from './invitations/policy.js';
import { markRedeemed, normalizeEmail } from './invitations/store.js';
import { sendAuthEmail, escapeHtml, isEmailConfigured, type EmailSender } from './email.js';
import { seedBetterAuthAsyncStorage } from './better-auth-storage.js';
import { logger } from './logger.js';

// At module scope, i.e. isolate startup, never inside a request (better-auth#10315).
seedBetterAuthAsyncStorage();

export function parseEnvName(value: string | undefined): EnvName | null {
  return (ENV_NAMES as readonly string[]).includes(value ?? '') ? (value as EnvName) : null;
}

/** `DEV_SLOT` in `local`, else 0. A bad value throws: reading it as 0 aims at another stack. */
export function localSlotOf(env: Pick<Env, 'ENVIRONMENT' | 'DEV_SLOT'>): number {
  return env.ENVIRONMENT === 'local' ? parseDevSlot(env.DEV_SLOT) : 0;
}

export function localBaseOf(
  env: Pick<Env, 'ENVIRONMENT' | 'DEV_SLOT' | 'STACK_PUBLIC_BASE'>
): string | null {
  if (env.ENVIRONMENT !== 'local') return null;
  const base = parsePublicBase(env.STACK_PUBLIC_BASE);
  if (base !== null && localSlotOf(env) !== 0) {
    throw new RangeError(
      `a stack with a public base runs on slot 0, got DEV_SLOT ${env.DEV_SLOT} with ${base}`
    );
  }
  return base;
}

function d1Bindings(env: Env): Record<string, D1Database | undefined> {
  return envRecord<D1Database>(env);
}

/** The realm's auth D1, `AUTH_DB_<REALM>`; an absent one throws a per-product 503. */
export function realmDatabase(env: Env, realm: string): D1Database {
  const bindingName = authDbBindingName(realm);
  const db = d1Bindings(env)[bindingName];
  if (!db) throw new RealmUnconfiguredError(realm, bindingName);
  return db;
}

export interface RealmBindingStatus {
  realm: string;
  binding: string;
  bound: boolean;
}

/** Which realms' auth D1 bindings are present, reported as data on /health. */
export function realmBindingReport(env: Env): {
  realms: RealmBindingStatus[];
  missing: RealmBindingStatus[];
} {
  const bindings = d1Bindings(env);
  const realms = realmsInUse().map((realm) => {
    const binding = authDbBindingName(realm);
    return { realm, binding, bound: Boolean(bindings[binding]) };
  });
  return { realms, missing: realms.filter((r) => !r.bound) };
}

export function signInPolicyFor(instance: ResolvedAuthInstance): SignInPolicyInput {
  return {
    realm: instance.realm,
    database: instance.database,
    owners: instance.owners,
    mode: instance.signInMode,
  };
}

/**
 * Installed on every instance: no product signs up openly. Fails closed on an empty owner list.
 */
function createSignInPolicyGuard(policy: SignInPolicyInput, sender: EmailSender) {
  return createAuthMiddleware(async (ctx) => {
    const body = ctx.body as Record<string, unknown> | undefined;
    const email = typeof body?.email === 'string' ? body.email : null;
    if (!email) return;

    // Before the policy check: a refusal only an allowed address could reach would name it.
    if (SILENT_DROP_PATHS.has(ctx.path) && !isEmailConfigured(sender)) {
      throw new APIError('SERVICE_UNAVAILABLE', {
        message: 'Email sign-in is not set up on this deployment',
      });
    }
    if (await isSignInAuthorized(policy, email)) return;

    // Invite-only sends pass, so the response cannot reveal membership; the sender drops the email.
    if (policy.mode === 'invite-only' && SILENT_DROP_PATHS.has(ctx.path)) return;

    throw new APIError('FORBIDDEN', { message: 'Sign-in is not available on this origin' });
  });
}

/**
 * Every Better Auth sign-in ends here, passkeys and earlier links too: neither names an email.
 */
function createSessionPolicyHook(policy: SignInPolicyInput) {
  return async (session: { userId: string }): Promise<void> => {
    const user = await policy.database
      .prepare('SELECT email FROM "user" WHERE id = ?')
      .bind(session.userId)
      .first<{ email: string }>();
    if (user && (await isSignInAuthorizedNow(policy, user.email))) return;
    throw new APIError('FORBIDDEN', { message: 'Sign-in is not available on this origin' });
  };
}

/**
 * After the response, so neither timing nor a failure marks an allowed address. Logs only the
 * error's code: its message can quote the address.
 */
function sendInBackground(
  instance: ResolvedAuthInstance,
  message: Omit<Parameters<typeof sendAuthEmail>[0], 'sender'>
): void {
  waitUntil(
    sendAuthEmail({ sender: instance.email, ...message }).catch((err: unknown) => {
      logger.error('auth_email_send_failed', 'A sign-in email could not be sent', undefined, {
        realm: instance.realm,
        code: String((err as { code?: unknown } | null)?.code ?? 'unknown'),
      });
    })
  );
}

export interface ResolvedAuthInstance {
  realm: string;
  // The product's display name: passkey prompts and sign-in emails say it.
  appName: string;
  // Every identity, session and passkey read and write goes here: no row is shared across realms.
  database: D1Database;
  // Per realm, so a `session_data` cookie cache cannot validate a foreign session.
  cookiePrefix: string;
  useSecureCookies: boolean;
  cookieSecure: boolean;
  sessionCookieName: string;
  baseURL: string;
  passkeyRpID: string;
  passkeyOrigin: string | null;
  cookieDomain: string | null;
  trustedOrigins: string[];
  plugins: readonly AuthPlugin[];
  email: EmailSender;
  owners: string[];
  installOwnerGuard: true;
  signInMode: SignInPolicy['mode'];
  inviteTtlHours: number;
}

export interface CookieNaming {
  cookiePrefix: string;
  useSecureCookies: boolean;
  secure: boolean;
  sessionCookieName: string;
}

/**
 * A realm's cookie names: `__Host-` for a host-only production realm, so no sibling can set one.
 * `__Secure-` is not prepended there, so the prefix is applied once.
 */
export function cookieNaming(
  realm: string,
  environment: string | undefined,
  cookieDomain: string | null,
  localBase: string | null = null
): CookieNaming {
  if (environment === 'local' && localBase === null) {
    return {
      cookiePrefix: realm,
      useSecureCookies: false,
      secure: false,
      sessionCookieName: `${realm}.session_token`,
    };
  }
  const hostPrefixed =
    environment === 'local' ||
    ((parseEnvName(environment) ?? 'production') === 'production' && cookieDomain === null);
  if (hostPrefixed) {
    const cookiePrefix = `__Host-${realm}`;
    return {
      cookiePrefix,
      useSecureCookies: false,
      secure: true,
      sessionCookieName: `${cookiePrefix}.session_token`,
    };
  }
  return {
    cookiePrefix: realm,
    useSecureCookies: true,
    secure: true,
    sessionCookieName: `__Secure-${realm}.session_token`,
  };
}

/**
 * Every product takes one path: origins from `deriveAuthConfig`, the realm's store by convention.
 */
export function resolveAuthInstance(env: Env, product: ProductManifest): ResolvedAuthInstance {
  const localBase = localBaseOf(env);
  const cfg = deriveAuthConfig(
    product,
    parseEnvName(env.ENVIRONMENT) ?? 'production',
    envRecord<string>(env),
    { localSlot: localSlotOf(env), localBase }
  );
  const naming = cookieNaming(
    authCookiePrefix(product),
    env.ENVIRONMENT,
    cfg.cookieDomain,
    localBase
  );
  return {
    // Realm drives the store and the cookie namespace: distinct realms are physically isolated.
    realm: product.auth.realm,
    appName: product.name,
    database: realmDatabase(env, product.auth.realm),
    cookiePrefix: naming.cookiePrefix,
    useSecureCookies: naming.useSecureCookies,
    cookieSecure: naming.secure,
    sessionCookieName: naming.sessionCookieName,
    baseURL: cfg.baseURL,
    passkeyRpID: cfg.rpID,
    passkeyOrigin: cfg.authOrigin,
    cookieDomain: cfg.cookieDomain,
    trustedOrigins: cfg.trustedOrigins,
    plugins: product.auth.plugins,
    email: {
      binding: env.EMAIL,
      from: cfg.email.from || env.EMAIL_FROM,
      replyTo: cfg.email.replyTo,
    },
    owners: cfg.owners,
    installOwnerGuard: true,
    signInMode: product.auth.signIn.mode,
    inviteTtlHours: inviteTtlHoursOf(product.auth.signIn),
  };
}

/** By product id, not the forwarded host: break-glass routes act on their own realm. */
export function resolveInstanceForProduct(env: Env, productId: string): ResolvedAuthInstance {
  return resolveAuthInstance(env, getProduct(productId));
}

/** Build the full Better Auth options object for a product. */
export function buildAuthOptions(env: Env, product: ProductManifest) {
  return buildAuthOptionsFrom(env, resolveAuthInstance(env, product));
}

/** Build Better Auth options from a resolved instance descriptor. */
function buildAuthOptionsFrom(env: Env, instance: ResolvedAuthInstance) {
  return {
    database: instance.database,
    baseURL: instance.baseURL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    appName: instance.appName,
    trustedOrigins: instance.trustedOrigins,
    emailAndPassword: { enabled: false },
    // Canonical plugin order: a product drops a plugin by omitting it.
    plugins: [
      ...(instance.plugins.includes('passkey')
        ? [
            passkey({
              // Host-scoped passkeys: a registrable-domain rpID is shared with every sibling host.
              rpID: instance.passkeyRpID,
              rpName: instance.appName,
              origin: instance.passkeyOrigin,
              authenticatorSelection: {
                residentKey: 'required',
                userVerification: 'required',
              },
            }),
          ]
        : []),
      ...(instance.plugins.includes('magicLink')
        ? [
            magicLink({
              sendMagicLink: async ({ email, url }) => {
                if (
                  instance.signInMode === 'invite-only' &&
                  !(await isSignInAuthorized(signInPolicyFor(instance), email))
                ) {
                  return;
                }
                sendInBackground(instance, {
                  to: email,
                  subject: `Sign in to ${instance.appName}`,
                  html: `<a href="${escapeHtml(url)}">Click here to sign in</a>`,
                  text: `Click here to sign in: ${url}`,
                });
              },
              expiresIn: 900,
            }),
          ]
        : []),
      ...(instance.plugins.includes('emailOTP')
        ? [
            emailOTP({
              sendVerificationOTP: async ({ email, otp }) => {
                if (
                  instance.signInMode === 'invite-only' &&
                  !(await isSignInAuthorized(signInPolicyFor(instance), email))
                ) {
                  return;
                }
                sendInBackground(instance, {
                  to: email,
                  subject: `Your verification code: ${otp}`,
                  html: `<p>Your verification code is: <strong>${escapeHtml(otp)}</strong></p>`,
                  text: `Your verification code is: ${otp}`,
                });
              },
            }),
          ]
        : []),
    ],
    session: {
      expiresIn: 7 * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
      cookieCache: {
        enabled: true,
        maxAge: 5 * 60,
      },
    },
    advanced: {
      // A shared prefix and secret would let one realm's cookie cache validate another's session.
      cookiePrefix: instance.cookiePrefix,
      useSecureCookies: instance.useSecureCookies,
      defaultCookieAttributes: {
        sameSite: 'lax' as const,
        secure: instance.cookieSecure,
        httpOnly: true,
        path: '/',
        // A Domain cookie would reach every sibling host; only shared-domain realms set one.
        ...(instance.cookieDomain ? { domain: instance.cookieDomain } : {}),
      },
    },
    databaseHooks: {
      session: { create: { before: createSessionPolicyHook(signInPolicyFor(instance)) } },
    },
    hooks: {
      before: createSignInPolicyGuard(signInPolicyFor(instance), instance.email),
      ...(instance.signInMode === 'invite-only'
        ? { after: createInviteRedeemAfterHook(instance) }
        : {}),
    },
  };
}

/** Stamps the redeemed invitation for the audit trail; never fails a completed sign-in. */
function createInviteRedeemAfterHook(instance: ResolvedAuthInstance) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async (ctx: any) => {
    const path = ctx?.path ?? '';
    const isCompletion =
      path.includes('/magic-link') || path.includes('/email-otp') || path.includes('/sign-in');
    if (!isCompletion) return { response: ctx?.context?.returned };

    const user = ctx?.context?.newSession?.user ?? ctx?.context?.session?.user;
    if (!user?.id || !user?.email) return { response: ctx?.context?.returned };

    try {
      await markRedeemed(instance.database, user.email, user.id, new Date());
      // Drops the cached positive verdict, so the owner UI and revocation see the change now.
      invalidateSignInVerdict(instance.realm, normalizeEmail(user.email));
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'invite_redeem_failed',
          realm: instance.realm,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    }
    return { response: ctx?.context?.returned };
  };
}

/**
 * Creates the Better Auth instance for a product. It outlives a request, so it holds no
 * ExecutionContext: email goes out through the module-level `waitUntil`.
 */
export function createAuth(env: Env, product: ProductManifest) {
  return betterAuth(buildAuthOptions(env, product));
}

export type Auth = ReturnType<typeof createAuth>;

/** At most one cached instance per isolate and product; an isolate serves one environment. */
const _authByProduct = new Map<string, Auth>();

// Better Auth's `SchemaMismatchError`, by its `code`: `@better-auth/core` is not a dependency here.
const isSchemaMismatch = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === 'SCHEMA_MISMATCH';

/**
 * The cached instance, or a new one, cached once its context and first schema check settle, or once
 * the check fails with a schema mismatch, which Better Auth keeps and rethrows without asking D1.
 * Each settles only in the request that created it, so a request that ends first leaves nothing
 * cached, and until one settles a cold isolate may build several, even within one request. Nothing
 * here calls `invalidateSchemaChecks`, which would hand a cached instance a new pending check.
 */
export function getAuth(env: Env, product: ProductManifest): Auth {
  const cached = _authByProduct.get(product.id);
  if (cached) return cached;
  const auth = createAuth(env, product);
  const keep = () => void _authByProduct.set(product.id, auth);
  auth.$context
    .then((context) => context.checkSchema?.())
    .then(keep, (error: unknown) => {
      if (isSchemaMismatch(error)) return keep();
      // Possibly transient, such as a D1 error, so the next request builds a new instance.
      logger.warn('auth-init-failed', 'Better Auth init or its schema check failed', {
        product: product.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  return auth;
}

/** Checks the session in the product's own realm, so another realm's cookie resolves to nothing. */
export function createSessionChecker(env: Env, product: ProductManifest) {
  return async (headers: Headers) => {
    const session = await getAuth(env, product).api.getSession({ headers });
    if (!session) return null;
    return {
      user: { id: session.user.id, email: session.user.email },
      session: {
        ...(session.session as unknown as Record<string, unknown>),
        createdAt: session.session.createdAt,
      },
    };
  };
}
