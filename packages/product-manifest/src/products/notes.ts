import { workersDevApex } from '../account.js';
import type { ProductManifestInput } from '../schema.js';

/**
 * Notes, the example product. Sign-in is invite-only: `NOTES_OWNER_EMAILS` may sign in and invite
 * others. Deployed on workers.dev, which is on the Public Suffix List, so the cookie is host-only
 * and the passkey rpID is the full host.
 */
export const notes: ProductManifestInput = {
  id: 'notes',
  name: 'Notes',
  frontendWorker: 'notes-app-worker',
  brand: {
    glyph: 'NotebookPen',
    hue: 200,
    lightness: 55,
    chroma: 10,
    shortName: 'Notes',
  },
  themeStorage: { storageKey: 'notes:theme-mode', persist: 'mode-only' },
  domains: {
    local: { port: 8811, vitePort: 5179 },
    staging: { apex: workersDevApex('notes-app-staging'), extraTrustedOrigins: [] },
    production: { apex: workersDevApex('notes-app'), extraTrustedOrigins: [] },
  },
  auth: {
    realm: 'notes',
    plugins: ['passkey', 'magicLink'],
    signIn: { mode: 'invite-only', ownerEmailEnvVar: 'NOTES_OWNER_EMAILS' },
    cookieStrategy: 'host-only',
    rpIdRule: 'full-host',
  },
  tenancy: 'single-owner',
  // A route group this list omits is 404'd for the product by `requireRouteGroup`.
  routeGroups: ['preferences', 'invitations', 'notes'],
  maintenanceFlagKey: 'maintenance:notes:enabled',
  featureFlags: {},
};
