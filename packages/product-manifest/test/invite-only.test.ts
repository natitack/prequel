import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INVITE_TTL_HOURS,
  ProductManifestSchema,
  SignInPolicySchema,
  assertCoherentRealms,
  deriveAuthConfig,
  inviteTtlHoursOf,
  requiredSecretsForEnv,
  resolveOwners,
  PRODUCTS,
} from '../src/index.js';
import { probe } from './fixtures.js';

/**
 * Pins that the mode names a bootstrap allow-list, which every consumer reads whatever the mode.
 * An empty list would make the owner guard reject every address, the operator's included.
 */
const inviteOnlyProduct = probe;

const names = (list: { name: string }[]) => list.map((s) => s.name);

describe('invite-only requires a bootstrap allow-list', () => {
  it('rejects a policy with no owner env var — the shape that locks everyone out', () => {
    expect(() => SignInPolicySchema.parse({ mode: 'invite-only' })).toThrow();
    expect(() => SignInPolicySchema.parse({ mode: 'invite-only', ownerEmailEnvVar: '' })).toThrow();
    expect(SignInPolicySchema.parse({ mode: 'invite-only', ownerEmailEnvVar: 'X' })).toEqual({
      mode: 'invite-only',
      ownerEmailEnvVar: 'X',
    });
  });

  it('derives a NON-EMPTY owner list, so the sign-in guard admits the operator', () => {
    const product = inviteOnlyProduct();
    const cfg = deriveAuthConfig(product, 'production', {
      PROBE_OWNER_EMAILS: 'Ops@Example.com, dev@example.com',
    });

    // The gateway installs the sign-in guard for every product, so an empty list rejects all.
    expect(cfg.owners).toEqual(['ops@example.com', 'dev@example.com']);
  });

  it('fails closed when the declared var is unset', () => {
    const cfg = deriveAuthConfig(inviteOnlyProduct(), 'production', {});
    expect(cfg.owners).toEqual([]);
  });

  it('requires the owner secret at deploy time', () => {
    // Silence here would let an unusable product pass the `secrets:check:remote` gate.
    const product = inviteOnlyProduct();
    const secrets = requiredSecretsForEnv('production', [product]);
    expect(secrets.find((s) => s.name === 'PROBE_OWNER_EMAILS')?.product).toBe('probe');
    expect(names(requiredSecretsForEnv('production'))).toContain('NOTES_OWNER_EMAILS');

    for (const p of [...PRODUCTS, product]) {
      const envVar = p.auth.signIn.ownerEmailEnvVar;
      expect(resolveOwners(p, { [envVar]: 'a@b.com' })).toEqual(['a@b.com']);
    }
  });
});

describe('invite-only must declare the invitations route group', () => {
  /** Without the `invitations` group, the bootstrap owners can sign in and invite nobody. */
  function build(routeGroups: string[], mode: 'invite-only' | 'allowlist' = 'invite-only') {
    const base = inviteOnlyProduct();
    return () =>
      ProductManifestSchema.parse({
        ...base,
        auth: { ...base.auth, signIn: { mode, ownerEmailEnvVar: 'PROBE_OWNER_EMAILS' } },
        routeGroups,
      });
  }

  it('rejects an invite-only product whose routeGroups omit it', () => {
    expect(build(['preferences'])).toThrow(/invitations/);
  });

  it('accepts it once declared', () => {
    expect(build(['preferences', 'invitations'])).not.toThrow();
  });

  it('does not require it for other modes — only invite-only issues invitations', () => {
    expect(build(['preferences'], 'allowlist')).not.toThrow();
  });
});

describe('every policy names an owner var', () => {
  it('resolveOwners reads it for allowlist AND invite-only, failing closed when unset', () => {
    const allowlist = ProductManifestSchema.parse({
      ...inviteOnlyProduct(),
      auth: {
        ...inviteOnlyProduct().auth,
        signIn: { mode: 'allowlist', ownerEmailEnvVar: 'PROBE_OWNER_EMAILS' },
      },
    });
    expect(resolveOwners(allowlist, { PROBE_OWNER_EMAILS: ' A@Example.com ' })).toEqual([
      'a@example.com',
    ]);
    expect(resolveOwners(allowlist, {})).toEqual([]);
    expect(resolveOwners(inviteOnlyProduct(), {})).toEqual([]);
  });

  it('defaults the invite TTL and honours an override', () => {
    expect(inviteTtlHoursOf({ mode: 'invite-only', ownerEmailEnvVar: 'A' })).toBe(
      DEFAULT_INVITE_TTL_HOURS
    );
    expect(
      inviteTtlHoursOf({ mode: 'invite-only', ownerEmailEnvVar: 'A', inviteTtlHours: 24 })
    ).toBe(24);
    expect(inviteTtlHoursOf({ mode: 'allowlist', ownerEmailEnvVar: 'A' })).toBe(
      DEFAULT_INVITE_TTL_HOURS
    );
    expect(() =>
      SignInPolicySchema.parse({ mode: 'invite-only', ownerEmailEnvVar: 'A', inviteTtlHours: 0 })
    ).toThrow();
  });
});

describe('realm coherence covers invite-only', () => {
  it('rejects two invite-only products sharing a realm with different owner vars', () => {
    const a = inviteOnlyProduct();
    const b = { ...inviteOnlyProduct({ ownerEmailEnvVar: 'OTHER_OWNERS' }), id: 'probe-2' };
    // Same realm with a different allow-list is ambiguous for one shared auth store.
    expect(() => assertCoherentRealms([a, b])).toThrow(/divergent auth policy/);
  });

  it('accepts two invite-only products that genuinely share one allow-list', () => {
    const a = inviteOnlyProduct();
    const b = { ...inviteOnlyProduct(), id: 'probe-2' };
    expect(() => assertCoherentRealms([a, b])).not.toThrow();
  });
});
