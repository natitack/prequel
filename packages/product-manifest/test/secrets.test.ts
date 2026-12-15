import { describe, it, expect } from 'vitest';
import {
  requiredSecretsForEnv,
  ProductManifestSchema,
  PRODUCTS,
  type RequiredSecret,
} from '../src/index.js';
import { LEDGER, LEDGER_INPUT, probe, withAuth } from './fixtures.js';

const names = (list: RequiredSecret[]) => list.map((s) => s.name);

describe('requiredSecretsForEnv', () => {
  it('includes the base secrets plus every product owner allow-list var', () => {
    const production = names(requiredSecretsForEnv('production'));
    expect(production).toEqual(
      expect.arrayContaining(['GATEWAY_SECRET', 'EMAIL_FROM', 'BETTER_AUTH_SECRET'])
    );
    // Origin-derived values come from the manifest, not secrets, so the gate must not demand them.
    expect(production).not.toContain('RP_ID');
    expect(production).not.toContain('AUTH_BASE_URL');
    // Email delivery is a binding, not a secret: a key nothing sets would fail the gate forever.
    expect(production).not.toContain('RESEND_API_KEY');
    // Per-product owner vars, which close the inert-secret gap.
    expect(production).toContain('NOTES_OWNER_EMAILS');
  });

  it('requires E2E_TEST_SECRET only in staging', () => {
    expect(names(requiredSecretsForEnv('staging'))).toContain('E2E_TEST_SECRET');
    expect(names(requiredSecretsForEnv('production'))).not.toContain('E2E_TEST_SECRET');
    expect(names(requiredSecretsForEnv('local'))).not.toContain('E2E_TEST_SECRET');
  });

  it('treats BETTER_AUTH_SECRET as required only in deployed envs (local has a fallback)', () => {
    expect(names(requiredSecretsForEnv('local'))).not.toContain('BETTER_AUTH_SECRET');
    expect(names(requiredSecretsForEnv('staging'))).toContain('BETTER_AUTH_SECRET');
    expect(names(requiredSecretsForEnv('production'))).toContain('BETTER_AUTH_SECRET');
  });

  it('does not list wrangler [vars] (they live in wrangler.toml, always present)', () => {
    const production = names(requiredSecretsForEnv('production'));
    expect(production).not.toContain('DEFAULT_TENANT_ID');
    expect(production).not.toContain('COOKIE_DOMAIN');
    expect(production).not.toContain('BASE_DOMAIN');
    expect(production).not.toContain('ENVIRONMENT');
  });

  it('reads the registry unless given a product list', () => {
    expect(requiredSecretsForEnv('production')).toEqual(
      requiredSecretsForEnv('production', PRODUCTS)
    );
    expect(requiredSecretsForEnv('production', []).every((s) => s.source === 'base')).toBe(true);
  });

  it('adds a product email From var when the product declares auth.email', () => {
    // A dedicated sending domain needs no key var: delivery goes through the send_email binding.
    const withEmail = withAuth(LEDGER, {
      email: { fromEnvVar: 'LEDGER_EMAIL_FROM', replyToEnvVar: 'LEDGER_EMAIL_REPLY_TO' },
    });
    const list = requiredSecretsForEnv('production', [withEmail]);
    expect(list.find((s) => s.name === 'LEDGER_EMAIL_FROM')).toMatchObject({
      source: 'product',
      product: 'ledger',
    });
    // Reply-To is optional, so its var is not required.
    expect(names(list)).not.toContain('LEDGER_EMAIL_REPLY_TO');
    expect(names(requiredSecretsForEnv('production', [LEDGER]))).not.toContain('LEDGER_EMAIL_FROM');
  });

  it('strips a resendApiKeyEnvVar a manifest still declares', () => {
    // A leftover field must not parse silently into a required secret: Zod strips unknown keys.
    const parsed = ProductManifestSchema.parse({
      ...LEDGER_INPUT,
      auth: {
        ...LEDGER_INPUT.auth,
        email: { fromEnvVar: 'LEDGER_EMAIL_FROM', resendApiKeyEnvVar: 'LEDGER_RESEND_KEY' },
      },
    });
    expect(parsed.auth.email).not.toHaveProperty('resendApiKeyEnvVar');
    expect(names(requiredSecretsForEnv('production', [parsed]))).not.toContain('LEDGER_RESEND_KEY');
  });

  it('marks base vs product provenance', () => {
    const list = requiredSecretsForEnv('production', [LEDGER, probe()]);
    expect(list.find((s) => s.name === 'GATEWAY_SECRET')?.source).toBe('base');
    expect(list.find((s) => s.name === 'LEDGER_OWNER_EMAILS')).toMatchObject({
      source: 'product',
      product: 'ledger',
    });
    expect(list.find((s) => s.name === 'PROBE_OWNER_EMAILS')).toMatchObject({
      source: 'product',
      product: 'probe',
    });
  });

  it('says what an unset owner var breaks, per access mode', () => {
    const list = requiredSecretsForEnv('production', [LEDGER, probe()]);
    expect(list.find((s) => s.name === 'LEDGER_OWNER_EMAILS')?.note).toMatch(/allow-list/);
    expect(list.find((s) => s.name === 'PROBE_OWNER_EMAILS')?.note).toMatch(/invite/);
  });

  it('de-duplicates by name, keeping the first product to declare it', () => {
    // Two products in one realm share its owner var; the gate must list it once.
    const twin = withAuth(LEDGER, {}, 'ledger-twin');
    const list = requiredSecretsForEnv('production', [LEDGER, twin]);
    expect(new Set(names(list)).size).toBe(names(list).length);
    expect(list.filter((s) => s.name === 'LEDGER_OWNER_EMAILS')).toEqual([
      expect.objectContaining({ product: 'ledger' }),
    ]);
  });

  it('lists an owner var for every product in the registry', () => {
    const list = requiredSecretsForEnv('production');
    for (const product of PRODUCTS) {
      expect(names(list)).toContain(product.auth.signIn.ownerEmailEnvVar);
    }
  });
});
