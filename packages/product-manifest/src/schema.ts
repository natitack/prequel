/** The declarative record of a product, read by every gateway subsystem; zod-only, isomorphic. */

import { z } from 'zod';
import { localOrigin, viteLabel } from './local-host.js';

export const ENV_NAMES = ['local', 'staging', 'production'] as const;
export const EnvNameSchema = z.enum(ENV_NAMES);
export type EnvName = z.infer<typeof EnvNameSchema>;

export const AuthPluginSchema = z.enum(['passkey', 'magicLink', 'emailOTP']);
export type AuthPlugin = z.infer<typeof AuthPluginSchema>;

/** Every mode restricts sign-in. Modes: `packages/product-manifest/README.md#access-modes`. */
const SignInPolicyUnion = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('allowlist'), ownerEmailEnvVar: z.string().min(1) }),
  z.object({
    mode: z.literal('invite-only'),
    ownerEmailEnvVar: z.string().min(1),
    inviteTtlHours: z.number().int().min(1).max(2160).optional(),
  }),
]);

export const SignInPolicySchema = z.preprocess((value) => {
  if (value && typeof value === 'object' && (value as { mode?: unknown }).mode === 'owner-only') {
    return { ...(value as Record<string, unknown>), mode: 'allowlist' };
  }
  return value;
}, SignInPolicyUnion);
export type SignInPolicy = z.infer<typeof SignInPolicyUnion>;

export const DEFAULT_INVITE_TTL_HOURS = 168;

export function inviteTtlHoursOf(signIn: SignInPolicy): number {
  return signIn.mode === 'invite-only'
    ? (signIn.inviteTtlHours ?? DEFAULT_INVITE_TTL_HOURS)
    : DEFAULT_INVITE_TTL_HOURS;
}

/** Each field names an env var, never a value; delivery uses the account's `send_email` binding. */
export const EmailConfigSchema = z.object({
  fromEnvVar: z.string().min(1),
  replyToEnvVar: z.string().min(1).optional(),
});
export type EmailConfig = z.infer<typeof EmailConfigSchema>;

export const AuthAudienceSchema = z.object({
  /** Products sharing a realm share sign-in; the value becomes a D1 binding name. */
  realm: z.string().regex(/^[a-z][a-z0-9-]*$/, {
    message: 'realm must be a lowercase slug: /^[a-z][a-z0-9-]*$/ (maps to a D1 binding name)',
  }),
  plugins: z.array(AuthPluginSchema).nonempty(),
  signIn: SignInPolicySchema,
  /** `host-only` is the only safe choice on a Public Suffix List host. */
  cookieStrategy: z.enum(['shared-domain', 'host-only']),
  rpIdRule: z.enum(['base-domain', 'full-host']),
  rpIdOverride: z.string().min(1).optional(),
  cookieDomainOverride: z.string().min(1).optional(),
  email: EmailConfigSchema.optional(),
});
export type AuthAudience = z.infer<typeof AuthAudienceSchema>;

/** Enforced by `requireRouteGroup`: a segment no group owns is denied. */
export const ROUTE_GROUPS = ['preferences', 'invitations', 'notes'] as const;
export const RouteGroupSchema = z.enum(ROUTE_GROUPS);
export type RouteGroup = z.infer<typeof RouteGroupSchema>;

/** The workers each group calls; `gen:topology` fails a worker the gateway does not bind. */
export const ROUTE_GROUP_WORKERS: Readonly<Record<RouteGroup, readonly string[]>> = {
  preferences: [],
  invitations: [],
  notes: ['notes-worker'],
};

export const DomainSetSchema = z.object({
  apex: z.string().url(),
  wildcard: z.string().min(1).optional(),
  /** May the `wildcard` hosts sign in? Required with `wildcard`; see README `## Domains`. */
  trustSubdomainOrigins: z.boolean().optional(),
  zoneName: z.string().min(1).optional(),
  extraTrustedOrigins: z.array(z.string().url()),
});
export type DomainSet = z.infer<typeof DomainSetSchema>;

const DevPortSchema = z.number().int().min(1024).max(65_535);

export const LocalPortsSchema = z.object({
  port: DevPortSchema,
  vitePort: DevPortSchema,
});
export type LocalPorts = z.infer<typeof LocalPortsSchema>;

export type LocalDomainSet = DomainSet & LocalPorts;

export function deriveLocalDomainSet(id: string, ports: LocalPorts): LocalDomainSet {
  return {
    ...ports,
    apex: localOrigin(id),
    extraTrustedOrigins: [localOrigin(viteLabel(id))],
  };
}

export const FeatureFlagValueSchema = z.union([z.boolean(), z.string(), z.number()]);
export type FeatureFlagValue = z.infer<typeof FeatureFlagValueSchema>;

export const TenancySchema = z.enum(['none', 'single-owner']);
export type Tenancy = z.infer<typeof TenancySchema>;

/** A third-party API under one path prefix, with its own CORS, maintenance and rate limit. */
export const PublishedApiSchema = z.object({
  prefix: z.string().regex(/^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/, 'a path prefix like /product/v1'),
  publicCors: z.boolean(),
  maintenanceExempt: z.boolean(),
  rateLimit: z.object({
    anonymous: z.number().int().positive(),
    perToken: z.number().int().positive(),
  }),
});
export type PublishedApi = z.infer<typeof PublishedApiSchema>;

/** Frozen identity for the icon, not the theme: an OS never re-fetches a home-screen icon. */
export const BrandSchema = z.object({
  /** Only the shape is checked here; `test/brand-glyphs.test.ts` proves the name resolves. */
  glyph: z.string().regex(/^[A-Z][A-Za-z0-9]*$/, {
    message: 'glyph must be a PascalCase lucide icon name, e.g. "HeartPulse"',
  }),
  hue: z.number().min(0).max(360),
  lightness: z.number().int().min(0).max(100),
  chroma: z.number().int().min(0).max(40),
  /** Capped at 12, where Android ellipsizes launcher labels. */
  shortName: z.string().min(1).max(12),
});
export type Brand = z.infer<typeof BrandSchema>;

/** Where the SPA persists its theme, as `public/theme-boot.js` reads it. */
export const ThemeStorageSchema = z
  .object({
    storageKey: z.string().regex(/^[\w:.-]+$/, {
      message: 'storageKey may hold only letters, digits, _ : . and -',
    }),
    persist: z.enum(['mode-only', 'json']),
    legacyModeKey: z
      .string()
      .regex(/^[\w:.-]+$/, { message: 'legacyModeKey may hold only letters, digits, _ : . and -' })
      .optional(),
  })
  .refine((storage) => storage.persist === 'json' || storage.legacyModeKey === undefined, {
    path: ['legacyModeKey'],
    message: "legacyModeKey migrates INTO a JSON blob, so it needs persist: 'json'",
  });
export type ThemeStorage = z.infer<typeof ThemeStorageSchema>;

export const ProductManifestSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    frontendWorker: z.string().min(1),
    /** Required: an optional brand would make `gen-app-icons.mjs` grow a skip branch. */
    brand: BrandSchema,
    themeStorage: ThemeStorageSchema,
    /** Needs `viewport-fit=cover` and a top safe-area inset; `app-icons:check` asserts both. */
    edgeToEdge: z.boolean().optional(),
    domains: z.object({
      local: LocalPortsSchema,
      staging: DomainSetSchema,
      production: DomainSetSchema,
    }),
    auth: AuthAudienceSchema,
    tenancy: TenancySchema,
    routeGroups: z.array(RouteGroupSchema).nonempty(),
    maintenanceFlagKey: z.string().min(1),
    publishedApi: PublishedApiSchema.optional(),
    featureFlags: z.record(z.string(), FeatureFlagValueSchema),
  })
  .superRefine((product, ctx) => {
    // `/invitations` alone issues invitations, so without it an invite-only product invites no one.
    if (
      product.auth.signIn.mode === 'invite-only' &&
      !product.routeGroups.includes('invitations')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['routeGroups'],
        message:
          `product "${product.id}" is invite-only but does not declare the 'invitations' ` +
          'route group — its owners could never issue an invitation',
      });
    }
  })
  .transform((product) => ({
    ...product,
    domains: {
      ...product.domains,
      local: deriveLocalDomainSet(product.id, product.domains.local),
    },
  }));
export type ProductManifestInput = z.input<typeof ProductManifestSchema>;
export type ProductManifest = z.output<typeof ProductManifestSchema>;
