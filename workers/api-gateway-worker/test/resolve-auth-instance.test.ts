/**
 * Characterization: the auth instance each product gets, in every environment. One row per
 * product and environment holds every field Better Auth is built from, as literals rather than
 * derived from the manifest, so a change to what any product authenticates against fails here
 * and a diff to this file is a change of auth behaviour.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { warmUpBudget } from '../src/test-helpers/fs-scaled-budget';
import worker from '../src/index.js';
import { LOCAL_FRONT_DOOR_PORT, getProduct, workersDevApex } from '@workers/product-manifest';
import { resolveInstanceForProduct } from '../src/auth.js';
import type { Env } from '../src/env.js';

type Environment = 'local' | 'staging' | 'production';
const ENVIRONMENTS: readonly Environment[] = ['local', 'staging', 'production'];

/** One distinct stand-in per auth D1 binding: identity proves which one was used. */
const D1 = {
  AUTH_DB: { binding: 'AUTH_DB' },
  AUTH_DB_NOTES: { binding: 'AUTH_DB_NOTES' },
};
const EMAIL = { send: () => Promise.resolve() };

/** Distinct values per product, so each row proves it read its own var. */
const OWNER_VARS = {
  NOTES_OWNER_EMAILS: ' Notes.Owner@Example.com , second@example.com',
};

function envFor(environment: Environment, vars: Record<string, string>): Env {
  return {
    ENVIRONMENT: environment,
    EMAIL,
    EMAIL_FROM: 'auth@example.test',
    ...D1,
    ...vars,
  } as unknown as Env;
}

function observe(productId: string, environment: Environment, vars = OWNER_VARS) {
  const r = resolveInstanceForProduct(envFor(environment, vars), productId);
  return {
    realm: r.realm,
    d1Binding: (r.database as unknown as { binding: string }).binding,
    cookiePrefix: r.cookiePrefix,
    baseURL: r.baseURL,
    passkeyRpID: r.passkeyRpID,
    passkeyOrigin: r.passkeyOrigin,
    cookieDomain: r.cookieDomain,
    trustedOrigins: r.trustedOrigins,
    plugins: r.plugins,
    email: {
      viaEmailBinding: r.email.binding === (EMAIL as unknown),
      from: r.email.from,
      replyTo: r.email.replyTo,
    },
    owners: r.owners,
    installOwnerGuard: r.installOwnerGuard,
    signInMode: r.signInMode,
    inviteTtlHours: r.inviteTtlHours,
  };
}

const SENDER = { viaEmailBinding: true, from: 'auth@example.test', replyTo: undefined };
const INVITE_ONLY = { installOwnerGuard: true, signInMode: 'invite-only', inviteTtlHours: 168 };

/** What a product's realm decides, whatever the environment. */
const REALM: Record<string, Record<string, unknown>> = {
  notes: {
    realm: 'notes',
    d1Binding: 'AUTH_DB_NOTES',
    cookiePrefix: 'notes',
    plugins: ['passkey', 'magicLink'],
    email: SENDER,
    owners: ['notes.owner@example.com', 'second@example.com'],
    ...INVITE_ONLY,
  },
};

/** A host-only, full-host-rpID origin: each of these products keeps both to its own host. */
function hostOnly(apex: string, ...extraTrustedOrigins: string[]) {
  return {
    baseURL: apex,
    passkeyRpID: new URL(apex).hostname,
    passkeyOrigin: apex,
    cookieDomain: null,
    trustedOrigins: [apex, ...extraTrustedOrigins],
  };
}

/** What each environment's apex decides; the workers.dev subdomain is the account's. */
const ORIGIN: Record<string, Record<Environment, ReturnType<typeof hostOnly>>> = {
  notes: {
    local: hostOnly(
      `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      `http://notes-vite.localhost:${LOCAL_FRONT_DOOR_PORT}`
    ),
    staging: hostOnly(workersDevApex('notes-app-staging')),
    production: hostOnly(workersDevApex('notes-app')),
  },
};

const ROWS = Object.keys(REALM).flatMap((id) => ENVIRONMENTS.map((e) => [id, e] as const));

describe('the resolved auth instance, per product and environment', () => {
  it.each(ROWS)('%s in %s', (productId, environment) => {
    const realm = REALM[productId];
    expect(observe(productId, environment)).toEqual({
      ...realm,
      ...ORIGIN[productId][environment],
      // Host-only products name production cookies `__Host-<realm>.*`; no other environment does.
      cookiePrefix:
        environment === 'production'
          ? `__Host-${realm.cookiePrefix as string}`
          : realm.cookiePrefix,
    });
  });

  it.each(ROWS)(
    '%s in %s names itself by its product, never the platform',
    (productId, environment) => {
      const r = resolveInstanceForProduct(envFor(environment, OWNER_VARS), productId);
      expect(r.appName).toBe(getProduct(productId).name);
    }
  );

  it.each(ROWS)('%s in %s fails closed when its owner var is unset', (productId, environment) => {
    const r = observe(productId, environment, {} as typeof OWNER_VARS);
    expect(r.owners).toEqual([]);
    expect(r.installOwnerGuard).toBe(true);
  });
});

/** The client-safe descriptor each product's SPA reads from GET /auth/config. */
const DESCRIPTOR: Record<string, Record<string, unknown>> = {
  notes: {
    realm: 'notes',
    productName: 'Notes',
    methods: ['passkey', 'magic-link'],
    allowRegistration: false,
    ownerRestricted: true,
    signInMode: 'invite-only',
  },
};

async function authConfigThroughGateway(host: string, environment: Environment) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request('http://gateway/auth/config', { headers: { 'X-Forwarded-Host': host } }),
    { ...(env as unknown as Env), ENVIRONMENT: environment },
    ctx
  );
  await waitOnExecutionContext(ctx);
  return { status: res.status, body: await res.json() };
}

describe('a request from the product apex reaches that product, through the whole gateway', () => {
  beforeAll(async () => {
    // The first fetch pays the worker's module-graph import.
    await authConfigThroughGateway(`notes.localhost:${LOCAL_FRONT_DOOR_PORT}`, 'local');
  }, warmUpBudget(env));

  it.each(ROWS)('%s in %s', async (productId, environment) => {
    const host = new URL(ORIGIN[productId][environment].baseURL).host;
    expect(await authConfigThroughGateway(host, environment)).toEqual({
      status: 200,
      body: DESCRIPTOR[productId],
    });
  });
});
