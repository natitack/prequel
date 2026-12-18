/**
 * Renderers for a product's `workers/<id>-app-worker/` tree.
 *
 * Template literals, not a `scripts/templates/` tree: there is no test harness for `scripts/**`,
 * so these sit under this package's coverage gate. The emitted files stay Prettier-exact, which
 * a fixed-point test enforces, since `format:check` reads them.
 *
 * A product's SPA host minus everything product-specific. The theme layer is
 * emitted: without the boot script, the theme-color meta flashes the wrong colour on a cold load.
 */

import type { ProductSpec } from './spec.js';
import { renderIconHeadBlock } from '../icons/head.js';
import { renderThemeBoot as renderBootScript } from '../icons/theme-boot.js';
import { alignRanges, type DependencyRanges } from './deps.js';

/**
 * `PAGE_BACKGROUND.light` from react-ui, restated because this package cannot import it.
 * `gen-app-icons.mjs --check` fails a drift.
 */
const PAGE_BACKGROUND_LIGHT = '#ffffff';
const PAGE_BACKGROUND_DARK = '#111111';

/* -------------------------------------------------------------------------- */
/* config                                                                     */
/* -------------------------------------------------------------------------- */

export function renderWranglerToml(spec: ProductSpec): string {
  const routes = (env: 'production' | 'staging'): string => {
    if (spec.isWorkersDev) return '';
    const zone = env === 'production' ? (spec.zone as string) : (spec.stagingZone as string);
    return `
[[env.${env}.routes]]
pattern = "${zone}/*"
zone_name = "${zone}"

[[env.${env}.routes]]
pattern = "*.${zone}/*"
zone_name = "${zone}"
`;
  };
  const workersDev = spec.isWorkersDev ? 'true' : 'false';

  return `# The ${spec.name} SPA host; worker/index.ts says what it does.
name = "${spec.workerName}"
compatibility_date = "2026-06-01"
main = "worker/index.ts"
# Local only: wrangler inherits it, so each [env.*] below states its own.
workers_dev = ${workersDev}

[dev]
port = ${spec.ports.worker}
ip = "0.0.0.0"
inspector_port = ${spec.ports.inspector}

[vars]
WORKER_ID = "${spec.workerDir}"
ENVIRONMENT = "local"

[[services]]
binding = "API_GATEWAY"
service = "${spec.gatewayServiceName}"

[assets]
binding = "ASSETS"
directory = "./dist"

[observability]
enabled = true

[env.production]
name = "${spec.workerName}"
# Matches whether the manifest apex is a workers.dev host (\`check:product-wiring\` C16).
# \`preview_urls\` is a separate flag: inherited, it gives every deployed version a public
# workers.dev origin outside the maintenance gate.
workers_dev = ${workersDev}
preview_urls = false

[env.production.vars]
WORKER_ID = "${spec.workerDir}"
ENVIRONMENT = "production"

[[env.production.services]]
binding = "API_GATEWAY"
service = "${spec.gatewayServiceName}"

[env.production.assets]
binding = "ASSETS"
directory = "./dist"

[env.production.observability]
enabled = true
${routes('production')}
[env.staging]
name = "${spec.stagingWorkerName}"
workers_dev = ${workersDev}
preview_urls = false

[env.staging.vars]
WORKER_ID = "${spec.workerDir}-staging"
ENVIRONMENT = "staging"

[[env.staging.services]]
binding = "API_GATEWAY"
service = "${spec.stagingGatewayServiceName}"

[env.staging.assets]
binding = "ASSETS"
directory = "./dist"

[env.staging.observability]
enabled = true
${routes('staging')}`;
}

/**
 * What a fresh shell imports, and nothing else: `knip` fails a declared
 * dependency nothing uses. A dependency the app grows into is added with the
 * code that imports it.
 */
const SPA_DEPENDENCIES: Readonly<Record<string, string>> = {
  '@better-auth/passkey': '1.7.18',
  '@fontsource-variable/ibm-plex-sans': '^5.3.0',
  '@fontsource/ibm-plex-mono': '^5.3.0',
  '@tanstack/react-query': '^5.103.2',
  '@workers/client-runtime': 'workspace:*',
  '@workers/react-ui': 'workspace:*',
  '@workers/spa-host': 'workspace:*',
  'better-auth': '1.7.18',
  'lucide-react': '^1.52.0',
  react: '^19.2.5',
  'react-dom': '^19.2.5',
  tailwindcss: '^4.3.3',
  zod: '^4.6.7',
};

const SPA_DEV_DEPENDENCIES: Readonly<Record<string, string>> = {
  '@cloudflare/vitest-plugin': '^1.4.4',
  '@cloudflare/workers-types': '^5.20260930.2',
  '@testing-library/jest-dom': '^7.0.1',
  '@testing-library/react': '^16.3.3',
  '@types/react': '^19.2.14',
  '@types/react-dom': '^19.0.0',
  '@typescript/native': 'npm:typescript@^7.0.2',
  '@vitest/coverage-istanbul': '^5.0.5',
  '@workers/client-config': 'workspace:*',
  '@workers/spa-e2e': 'workspace:*',
  concurrently: '^10.0.5',
  'happy-dom': '^21.0.4',
  typescript: 'npm:@typescript/typescript6@^6.0.2',
  vite: '^8.3.0',
  vitest: '~5.0.5',
  wrangler: '^4.115.0',
};

export interface RenderOptions {
  /**
   * The ranges the repo already declares (`collectDependencyRanges` over every
   * workspace's `package.json`). Each template range is replaced by the highest
   * of them, so the scaffold agrees with `syncpack:check` on the day it is
   * written. Empty: the template's literals.
   */
  readonly dependencyRanges?: DependencyRanges;
}

export function renderPackageJson(spec: ProductSpec, options: RenderOptions = {}): string {
  const live = options.dependencyRanges ?? new Map<string, readonly string[]>();
  return `${JSON.stringify(
    {
      name: spec.workerDir,
      version: '1.0.0',
      private: true,
      type: 'module',
      scripts: {
        dev: 'concurrently --kill-others-on-fail --names "WORKER,VITE" --prefix-colors "cyan,magenta" "npm:dev:worker" "npm:dev:vite"',
        'dev:vite': 'vite',
        // Not a bare wrangler dev: dev-worker.mjs applies the dev-slot offset and pins the
        // registry to this worktree. `check:product-wiring --only C21` fails a bypass.
        'dev:worker': 'node ../../scripts/dev/dev-worker.mjs',
        build: 'vite build && wrangler deploy --dry-run',
        preview: 'vite preview',
        // Covers tests and config: `tsconfig:check` flags a typecheck of the build set alone.
        typecheck: 'tsc -p tsconfig.json --noEmit',
        // Both suites, so `pnpm test` and a filtered run cover the app; forge reads each leg.
        test: 'pnpm run test:worker && pnpm run test:react',
        'test:worker': 'vitest run',
        'test:watch': 'vitest',
        'test:coverage': 'vitest run --coverage',
        'test:react': 'vitest run --config vitest.config.react.ts',
        'test:react:watch': 'vitest --config vitest.config.react.ts',
        'test:react:coverage': 'vitest run --config vitest.config.react.ts --coverage',
        screenshots: 'node e2e/screenshot.mjs',
      },
      dependencies: alignRanges(SPA_DEPENDENCIES, live),
      devDependencies: alignRanges(SPA_DEV_DEPENDENCIES, live),
    },
    null,
    2
  )}\n`;
}

/**
 * The app file set: `src` and `worker`, what Vite bundles and ships. `renderTsconfig` widens it.
 */
export function renderTsconfigBuild(spec: ProductSpec): string {
  // Hand-written rather than JSON.stringify: stringify always expands arrays one
  // element per line, while Prettier collapses short ones — and every emitted
  // .json is inside format:check's glob, so the difference is a red CI run on the
  // first scaffold. renderPackageJson can use stringify because it has no short
  // arrays. The fixed-point test in test/scaffold.test.ts is what keeps this honest.
  return `{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "incremental": true,
    "tsBuildInfoFile": "../../node_modules/.cache/tsbuildinfo/${spec.workerDir}.tsbuildinfo",
    "paths": {
      "@/*": ["./src/*"]
    },
    "types": ["@cloudflare/workers-types", "vite/client"]
  },
  "include": ["src", "worker"]
}
`;
}

/**
 * The wide file set, src, worker, tests and config, which `typecheck` compiles.
 * tsserver resolves the nearest tsconfig.json, so a test file missing here is a parse error in
 * ESLint. `tsconfig:check` catches it.
 *
 * `allowJs` lets the config files read `@workers/client-config`'s JSDoc types, else TS7016.
 */
export function renderTsconfig(spec: ProductSpec): string {
  return `{
  "extends": "./tsconfig.build.json",
  "compilerOptions": {
    "noEmit": true,
    "tsBuildInfoFile": "../../node_modules/.cache/tsbuildinfo/${spec.workerDir}.lint.tsbuildinfo",
    // Reads @workers/client-config's JSDoc types (plain .js, imported by the
    // vite and vitest configs). checkJs stays off, and src + worker hold no .js.
    "allowJs": true
  },
  "include": [
    "src",
    "worker",
    "test",
    "vite.config.ts",
    "vitest.config.ts",
    "vitest.config.react.ts"
  ]
}
`;
}

export function renderViteConfig(spec: ProductSpec): string {
  return `import { defineClientViteConfig } from '@workers/client-config/vite';

// ${spec.name}: dev server on ${spec.ports.vite}, proxying /api to the local worker on
// ${spec.ports.worker} — this product's local apex in the product manifest, which the
// gateway resolves as its own Better Auth origin and route-group audience.
export default defineClientViteConfig({
  root: import.meta.dirname,
  port: ${spec.ports.vite},
  apiProxyPort: ${spec.ports.worker},
});
`;
}

export function renderReactVitestConfig(): string {
  return `import { defineReactVitestConfig } from '@workers/client-config/vitest';

// Starter floors for a fresh shell, whose only modules are App, LoginForm and auth-client.
export default defineReactVitestConfig({
  root: __dirname,
  thresholds: { statements: 80, branches: 70, functions: 80, lines: 80 },
});
`;
}

export function renderWorkerVitestConfig(spec: ProductSpec): string {
  const marker = `${spec.name.toUpperCase()} SPA`;
  return `import { cloudflareTest } from '@cloudflare/vitest-plugin';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: './worker/index.ts',
      miniflare: {
        compatibilityDate: '2026-06-01',
        bindings: {
          WORKER_ID: '${spec.workerDir}',
          ENVIRONMENT: 'local',
        },
        serviceBindings: {
          // Paths arrive without /api: the proxy strips it.
          API_GATEWAY(request: Request): Response {
            const url = new URL(request.url);

            if (url.pathname === '/') {
              return Response.json({ service: 'api-gateway-worker', version: '1.0.0' });
            }

            if (url.pathname === '/health') {
              return Response.json({
                status: 'healthy',
                workerId: 'api-gateway-worker',
                timestamp: new Date().toISOString(),
              });
            }

            // Echoes the headers, so a test sees the \`X-Forwarded-Host\` the proxy stamps.
            if (url.pathname === '/test-echo-headers') {
              const reqHeaders: Record<string, string> = {};
              request.headers.forEach((value, key) => {
                reqHeaders[key] = value;
              });
              return Response.json({ headers: reqHeaders });
            }

            // Auth flows rely on a 302 passing through untouched.
            if (url.pathname === '/test-redirect') {
              return new Response(null, {
                status: 302,
                headers: { Location: 'https://accounts.google.com/consent' },
              });
            }

            return Response.json({ message: 'API Gateway Worker', path: url.pathname });
          },
          ASSETS(request: Request): Response {
            const url = new URL(request.url);
            if (url.pathname === '/') {
              return new Response('<!DOCTYPE html><html><body>${marker}</body></html>', {
                status: 200,
                headers: { 'Content-Type': 'text/html' },
              });
            }
            return new Response('Not found', { status: 404 });
          },
        },
      },
    }),
  ],

  test: {
    maxWorkers: 1,
    testTimeout: 15000,
    hookTimeout: 15000,
    include: ['test/proxy.test.ts'],

    // The shim declares no code to count; \`@workers/spa-host\`'s suite holds the proxy's floor.
    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'json', 'html'],
      include: ['worker/**/*.ts'],
    },
  },
});
`;
}

export function renderGitignore(): string {
  return `# Local design-screenshot output (route-mocked screenshot harness)
e2e/.screenshots/
`;
}

/* -------------------------------------------------------------------------- */
/* worker + app                                                               */
/* -------------------------------------------------------------------------- */

export function renderWorkerIndex(spec: ProductSpec): string {
  return `/**
 * The ${spec.name} SPA: serves the app from \`ASSETS\` and proxies /api/* to the gateway, stamping
 * \`X-Forwarded-Host\` so the gateway picks this origin's Better Auth instance and route groups.
 * Access is enforced at the gateway, not here.
 */
import { createSpaHost, forwardedHostStrategy, type SpaHostEnv } from '@workers/spa-host';

interface Env extends SpaHostEnv {
  WORKER_ID: string;
}

export default createSpaHost<Env>({
  workerId: '${spec.workerDir}',
  headerStrategy: forwardedHostStrategy(),
});
`;
}

export function renderIndexHtml(spec: ProductSpec): string {
  // The same renderer gen-app-icons.mjs injects into the hand-written index.html files, so the
  // two cannot drift. `theme-boot.js` must stay last in <head>: it rewrites the theme-color meta
  // above it, so that element must already exist.
  const iconBlock = renderIconHeadBlock({
    shortName: spec.brand.shortName,
    themeColor: PAGE_BACKGROUND_LIGHT,
  });
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${spec.name}</title>
    <meta name="description" content="${spec.name}." />
${iconBlock}
    <script src="/theme-boot.js"></script>
  </head>
  <body>
    <div id="root"></div>
    <!-- Portal mount point for overlays (react-ui parity) -->
    <div id="app-portal-root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;
}

export function renderIndexCss(): string {
  return `@import 'tailwindcss';

/* Shared design tokens + a package-relative @source that scans
   @workers/react-ui's components (see the package's styles/app.css). Position
   matters: this @import must stay before this file's own rules so the token
   fallbacks lose to later overrides. */
@import '@workers/react-ui/styles/app.css';

/* Register @workers/client-runtime's auth-ui components (the shared <SignIn>)
   for Tailwind scanning — Tailwind v4 doesn't follow package symlinks, so this
   @source-only entry is required or <SignIn>'s utility classes are purged. */
@import '@workers/client-runtime/styles/auth-ui.css';

body {
  margin: 0;
  min-height: 100vh;
  background: var(--color-background);
  color: var(--neutral-12);
  font-family: var(
    --font-sans,
    ui-sans-serif,
    system-ui,
    -apple-system,
    'Segoe UI',
    Roboto,
    sans-serif
  );
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
`;
}

/** `src/lib/theme.ts` — the product's default theme state and storage adapter. */
export function renderThemeLib(spec: ProductSpec): string {
  return `/**
 * A fixed brand accent, seeded from the \`brand\` block the app icon is drawn from
 * (packages/product-manifest/src/products/${spec.id}.ts), with light, dark and system selectable.
 * Only \`mode\` persists, as the manifest's \`themeStorage\` says; public/theme-boot.js is generated
 * from it, and test/theme-boot.test.ts fails while the two disagree.
 */
import {
  createLocalStorageThemeAdapter,
  type ThemeState,
  type ThemeStorageAdapter,
} from '@workers/react-ui/theme';

export const THEME_MODE_STORAGE_KEY = '${spec.themeStorage.storageKey}';

export const ${spec.camel.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_DEFAULT_STATE: ThemeState = {
  mode: 'system',
  primaryHue: ${spec.brand.hue},
  lightness: ${spec.brand.lightness},
  chroma: ${spec.brand.chroma},
  harmony: 'tetradic',
  secondarySource: 'off',
  secondaryHue: null,
  secondaryLightness: null,
  secondaryChroma: null,
  secondaryLock: true,
  radius: 0.5,
  fontSans: 'plex',
  iconSet: 'lucide',
  preset: null,
};

export const ${spec.camel}ThemeAdapter: ThemeStorageAdapter = createLocalStorageThemeAdapter({
  storageKey: THEME_MODE_STORAGE_KEY,
  defaults: ${spec.camel.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_DEFAULT_STATE,
  persist: 'mode-only',
});
`;
}

/**
 * `public/theme-boot.js` — anti-FOUC, and the first-paint theme-color write.
 * The same renderer `gen-app-icons.mjs` keeps every app's copy in step with.
 */
export function renderThemeBoot(spec: ProductSpec): string {
  return renderBootScript({ ...spec.themeStorage, darkBackground: PAGE_BACKGROUND_DARK });
}

export function renderMain(spec: ProductSpec): string {
  const constant = `${spec.camel.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_DEFAULT_STATE`;
  return `// First, since Zod reads \`jitless\` as each schema is built.
import './lib/zod-jitless';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { queryRetry } from '@workers/client-runtime/api';
import { ThemeProvider, bootTheme } from '@workers/react-ui/theme';
import { App } from './App';
import { ${spec.camel}ThemeAdapter, ${constant} } from './lib/theme';

// One typeface in every product, whatever the viewer's OS; with no font picker, a static import.
import '@fontsource-variable/ibm-plex-sans/wght.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';

import './index.css';

// The full OKLCH scales before React mounts; public/theme-boot.js already set light or dark.
bootTheme(${spec.camel}ThemeAdapter);

// One retry policy for every query: a 4xx or a 503 is not asked again.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: queryRetry() } } });

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider
        adapter={${spec.camel}ThemeAdapter}
        defaultState={${constant}}
        presetMode="derived"
      >
        <App />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>
);
`;
}

/** \`src/lib/zod-jitless.ts\`, which keeps Zod's eval probe from tripping the strict CSP. */
export function renderZodJitless(): string {
  return `/**
 * Zod's \`new Function('')\` feature probe is blocked by the CSP and raises a violation on every
 * load; \`jitless\` skips it. main.tsx imports this before any schema, since Zod reads the flag as
 * each schema is built.
 */
import { config } from 'zod';

config({ jitless: true });
`;
}

export function renderAuthClient(spec: ProductSpec): string {
  return `/**
 * Better Auth client for the ${spec.id} origin.
 *
 * Built from the shared \`createAppAuthClient\` factory; the gateway serves this
 * origin with host-only cookies against the ${spec.realm} realm's own auth database.
 */

import { createAppAuthClient } from '@workers/client-runtime';

export const authClient = createAppAuthClient();

export const { useSession } = authClient;
`;
}

export function renderApp(spec: ProductSpec): string {
  return `/** A spinner until the session resolves, so the sign-in form never flashes for a signed-in user. */
import { LogOut } from 'lucide-react';
import { Spinner } from '@workers/react-ui';
import { useSession, authClient } from './lib/auth-client';
import { LoginForm } from './components/LoginForm';

function Header({ signedIn }: { signedIn: boolean }) {
  return (
    <header
      className="flex items-center justify-between border-b px-4 py-3"
      style={{ borderColor: 'var(--neutral-6)' }}
    >
      <span className="text-base font-semibold">${spec.name}</span>
      {signedIn && (
        <button
          type="button"
          onClick={() => void authClient.signOut()}
          className="flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-sm hover:opacity-80"
          style={{ color: 'var(--neutral-11)' }}
        >
          <LogOut className="h-4 w-4" aria-hidden />
          Sign out
        </button>
      )}
    </header>
  );
}

export function App() {
  const { data: session, isPending } = useSession();

  if (isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner size="lg" className="text-neutral-11" aria-label="Loading" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen">
        <Header signedIn={false} />
        <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-16">
          <LoginForm />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Header signedIn />
      <main className="mx-auto max-w-4xl px-4 py-8">
        {/* The product's UI replaces this placeholder. */}
        <p style={{ color: 'var(--neutral-11)' }}>Signed in.</p>
      </main>
    </div>
  );
}
`;
}

export function renderLoginForm(spec: ProductSpec): string {
  const blurb =
    spec.mode === 'invite-only'
      ? `Invite-only: the gateway sends a link only to the owners in \`${spec.ownerVar}\`\n * and the addresses they invite, and answers every other address identically.`
      : `Allow-list: the gateway rejects any email outside \`${spec.ownerVar}\`, so\n * any other address gets a generic failure.`;

  return `/**
 * Sign-in for ${spec.name}, through the shared descriptor-driven \`<SignIn>\`.
 * ${blurb}
 * \`AUTH_CONFIG\` mirrors this product's manifest entry, which \`GET /api/auth/config\` also serves.
 */
import { SignIn, type AuthConfigDescriptor } from '@workers/client-runtime/auth-ui';
import { authClient } from '../lib/auth-client';

const AUTH_CONFIG: AuthConfigDescriptor = {
  realm: '${spec.realm}',
  productName: '${spec.name}',
  methods: ['magic-link', 'passkey'],
  signInMode: '${spec.mode}',
};

export function LoginForm() {
  return <SignIn auth={authClient} config={AUTH_CONFIG} />;
}
`;
}

export function renderScreenshot(spec: ProductSpec): string {
  return `#!/usr/bin/env node
/**
 * Design screenshots of ${spec.name} into e2e/.screenshots/, against \`pnpm run dev:vite\` with auth
 * mocked in the browser, so no backend runs. Only \`/api/auth/**\` is mocked: a surface that reads
 * other data needs a fixture its Zod schema accepts, or it photographs an error state.
 */
import {
  runScreenshots,
  installAuthMocks,
  buildSession,
  parseScreenshotArgs,
  defaultOut,
} from '@workers/spa-e2e';

const args = parseScreenshotArgs(process.argv.slice(2), {
  base: 'http://localhost:${spec.ports.vite}',
  out: defaultOut(import.meta.url),
});

const written = await runScreenshots({
  ...args,
  surfaces: [{ name: 'home', path: '/' }],
  // \`runScreenshots\` calls this unconditionally, so it throws without one.
  installMocks: (page) => installAuthMocks(page, { session: buildSession() }),
});

if (written.length === 0) {
  console.error('[shots] no screenshots were written — every surface failed.');
  process.exit(1);
}
`;
}

/* -------------------------------------------------------------------------- */
/* tests                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * `test/theme-boot.test.ts` — the suite every app keeps beside its adapter, so a
 * hand-edited adapter and the manifest-generated script cannot disagree unseen.
 */
export function renderThemeBootTest(spec: ProductSpec): string {
  const adapter = `${spec.camel}ThemeAdapter`;
  const defaults = `${spec.camel.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_DEFAULT_STATE`;
  return `/**
 * public/theme-boot.js is generated from the manifest and src/lib/theme.ts is written by hand, so
 * running the script on what the adapter saves proves they agree: a wrong key or shape boots light.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThemeMode } from '@workers/react-ui/theme';
import { ${adapter}, ${defaults} } from '../src/lib/theme';

// A variable specifier: the script is a classic browser file, run once per import.
const bootScript = '../public/theme-boot.js';
const matchMedia = window.matchMedia;

async function bootAfterSaving(mode: ThemeMode): Promise<HTMLElement> {
  ${adapter}.save({ ...${defaults}, mode });
  vi.resetModules();
  await import(/* @vite-ignore */ bootScript);
  return document.documentElement;
}

describe('public/theme-boot.js', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });
  afterEach(() => {
    window.matchMedia = matchMedia;
  });

  it('goes dark for the dark mode the adapter saves', async () => {
    const root = await bootAfterSaving('dark');
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.style.backgroundColor).not.toBe('');
  });

  it('stays light for a saved light mode, whatever the OS prefers', async () => {
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;
    const root = await bootAfterSaving('light');
    expect(root.classList.contains('dark')).toBe(false);
  });

  it('follows a dark OS for a saved system mode', async () => {
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;
    const root = await bootAfterSaving('system');
    expect(root.classList.contains('dark')).toBe(true);
  });
});
`;
}

export function renderAppTest(spec: ProductSpec): string {
  return `import type { ReactNode } from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from '../src/App';
// setup-react.ts mocks the auth client, which is created at module scope, before App imports it.
import { mockFetch, mockUseSession } from './setup-react';

function renderApp() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<App />, { wrapper: Wrapper });
}

describe('${spec.name} App shell', () => {
  beforeEach(() => mockFetch.mockReset());

  it('shows a loading spinner while the session resolves', () => {
    mockUseSession.mockReturnValue({ data: null, isPending: true, error: null });
    renderApp();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows the LoginForm when signed out, with no sign-out control', () => {
    mockUseSession.mockReturnValue({ data: null, isPending: false, error: null });
    renderApp();
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign out/i })).not.toBeInTheDocument();
  });

  it('shows the app and a sign-out control when signed in', () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: 'u1', email: 'owner@example.com' } },
      isPending: false,
      error: null,
    });
    renderApp();
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument();
  });
});
`;
}

export function renderLoginFormTest(spec: ProductSpec): string {
  return `import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LoginForm } from '../src/components/LoginForm';
import './setup-react';

describe('${spec.name} LoginForm', () => {
  it('renders the shared descriptor-driven sign-in surface', () => {
    render(<LoginForm />);
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});
`;
}

export function renderSetupReact(): string {
  return `/**
 * jest-dom matchers and the shared SPA setup from \`@workers/client-runtime/test-kit\`. The auth
 * client is created at module scope, so its \`vi.mock\` lives here, relative to this file, and a
 * test drives \`useSession\` through the exported mock.
 */
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import {
  createAuthClientMock,
  createUseSessionMock,
  installSpaTestSetup,
} from '@workers/client-runtime/test-kit';

const mockUseSession = createUseSessionMock();

vi.mock('../src/lib/auth-client', () => ({
  // No passkey surface: this app mounts no \`PasskeyManager\`.
  authClient: createAuthClientMock({ passkeys: false }),
  useSession: mockUseSession,
}));

const mockFetch = installSpaTestSetup({ useSession: mockUseSession });

export { mockFetch, mockUseSession };
`;
}

/**
 * \`test/env.d.ts\` — the entry \`exports\` from 'cloudflare:workers' is typed from.
 *
 * Undeclared, \`Cloudflare.GlobalProps["mainModule"]\` is empty and every
 * \`exports.default.fetch\` in test/proxy.test.ts is a TS2339.
 */
export function renderTestEnv(): string {
  return `// Types \`exports\` from 'cloudflare:workers' for test/proxy.test.ts; the entry is wrangler.toml's
// \`main\`.

declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import('../worker/index.js');
  }
}
`;
}

export function renderProxyTest(spec: ProductSpec): string {
  return `/** The proxy and SPA fallback, in workerd, against the gateway mock in vitest.config.ts. */
import { exports } from 'cloudflare:workers';
import { describeSpaProxy } from '@workers/spa-host/testing';

describeSpaProxy({
  product: '${spec.id}',
  fetch: (url, init) => exports.default.fetch(url, init),
  port: ${spec.ports.worker},
  cookie: '__Secure-${spec.realm}.session_token',
  spaMarker: '${spec.name.toUpperCase()} SPA',
});
`;
}

/* -------------------------------------------------------------------------- */
/* docs                                                                       */
/* -------------------------------------------------------------------------- */

export function renderReadme(spec: ProductSpec): string {
  const access =
    spec.mode === 'invite-only'
      ? `Invite-only. \`${spec.ownerVar}\` names the bootstrap owners; everyone else needs an invitation issued through \`/invitations\`.`
      : `Allow-list. Only the addresses in \`${spec.ownerVar}\` may sign in.`;

  return `# ${spec.name}

Generated by \`pnpm gen:product\`. The SPA lives here; every backend capability is
served by \`api-gateway-worker\` and reached through this worker's \`/api\` proxy.

## Quick reference

- **Worker**: \`${spec.workerName}\` (staging: \`${spec.stagingWorkerName}\`)
- **Ports**: worker ${spec.ports.worker} · inspector ${spec.ports.inspector} · vite ${spec.ports.vite}
- **Auth realm**: \`${spec.realm}\` — its own D1 store (\`${spec.authDbBinding}\`) and cookie prefix
- **Production**: ${spec.productionApex}
- **Staging**: ${spec.stagingApex}

## Access

${access}

## Route groups

The gateway serves this product only the route groups its manifest entry
declares (\`packages/product-manifest/src/products/${spec.id}.ts\`). A subtree you
have not declared returns 404 for this origin — add the group there, not a
workaround here.

## Development

\`\`\`bash
pnpm --filter ${spec.workerDir} run dev   # worker + vite together
pnpm --filter ${spec.workerDir} run test         # worker proxy + React suites
pnpm --filter ${spec.workerDir} run test:react   # the React suite alone
\`\`\`

---

## Invariants and gotchas

> The rules and measured incidents that matter to whoever changes this next.
> Break one and something usually fails quietly rather than loudly.

### Shape

A thin \`createSpaHost\` shim (\`worker/index.ts\`) with \`forwardedHostStrategy()\`,
which stamps \`X-Forwarded-Host\` on every \`/api\` call. That header is what makes
the gateway select this product's Better Auth instance AND its \`routeGroups\`
allow-list — so a request that bypasses this proxy names no product, and the
gateway refuses it with 421 \`unknown_product\`.

### Adding capability

1. Declare the backend route group in
   \`packages/product-manifest/src/products/${spec.id}.ts\`. Without it the gateway
   404s that subtree for this origin.
2. Add the UI under \`src/\`.
3. \`pnpm check:product-wiring\` after any config change.

### Not yet wired

- **Playwright** — only the route-mocked screenshot harness is emitted. A suite is
  a \`test:e2e\` script and a \`playwright.config.ts\`: \`scripts/lib/ci-checks.mjs\`
  then runs it in \`ci.yml\`'s \`spa-app-e2e\` job with no workflow edit, and this
  worker joins the \`spa_app_e2e\` filter in \`scripts/ci/ci-changed-scopes.sh\` so a
  change here turns that job on.
`;
}
