import { describe, it, expect } from 'vitest';
import { format, resolveConfig } from 'prettier';
import {
  allocatePorts,
  DEFAULT_SCAFFOLD_MODE,
  deriveProductSpec,
  deriveStagingZone,
  PORT_RANGES,
  SCAFFOLD_MODES,
  planFailures,
  renderProduct,
  renderProductManifest,
  renderProductsBarrel,
  renderSpaWorker,
  RESERVED_PORTS,
  scaffoldPlan,
  toCamel,
  type ClaimedPorts,
  type PortTriple,
  type ScaffoldAccessMode,
  type ScaffoldHost,
} from '../src/scaffold/index.js';
import {
  LOCAL_FRONT_DOOR_PORT,
  ProductManifestSchema,
  ROUTE_GROUPS,
  workersDevApex,
} from '../src/index.js';
import { renderThemeBoot } from '../src/icons/index.js';

/** The ports actually claimed in this repo today. */
const CLAIMED: ClaimedPorts = {
  worker: [8791, 8794, 8797, 8799, 8801, 8803, 8805, 8807, 8809],
  inspector: [9233, 9236, 9238, 9241, 9243, 9245, 9247, 9249, 9251],
  vite: [5173, 5175, 5177],
};

const PORTS: PortTriple = { worker: 8811, inspector: 9253, vite: 5179 };

function spec(overrides: Partial<Parameters<typeof deriveProductSpec>[0]> = {}) {
  return deriveProductSpec({
    id: 'atlas',
    name: 'Atlas',
    mode: 'allowlist',
    host: 'workers-dev',
    ownerVar: 'ATLAS_OWNER_EMAILS',
    ports: PORTS,
    ...overrides,
  });
}

describe('allocatePorts', () => {
  it('strides by 2 past the highest claimed port of each kind', () => {
    // Vite falls back to `port + 1` when its port is busy, so each app needs its own lane.
    expect(allocatePorts(CLAIMED, { reserved: [] })).toEqual(PORTS);
  });

  it('skips reserved ports', () => {
    const claimed: ClaimedPorts = { worker: [8079], inspector: [9230], vite: [5172] };
    expect(allocatePorts(claimed, { reserved: [5174] }).vite).not.toBe(5174);
    // The design lab's port is reserved by default, though no wrangler config claims it.
    const lab = RESERVED_PORTS.find((port) => port >= PORT_RANGES.vite[0]) ?? -1;
    expect(lab).toBeGreaterThan(0);
    expect(allocatePorts({ worker: [], inspector: [], vite: [lab - 1] }).vite).not.toBe(lab);
  });

  it('is idempotent — re-running for an existing product returns its own ports', () => {
    // Without `existing`, re-checking `atlas` after `brio` would compute a third, wrong triple.
    const withAtlas: ClaimedPorts = {
      worker: [...CLAIMED.worker, PORTS.worker],
      inspector: [...CLAIMED.inspector, PORTS.inspector],
      vite: [...CLAIMED.vite, PORTS.vite],
    };
    expect(allocatePorts(withAtlas, { existing: PORTS })).toEqual(PORTS);
  });

  it('honours a pin, and rejects one that collides or leaves the range', () => {
    expect(allocatePorts(CLAIMED, { pinned: { worker: 8850 } }).worker).toBe(8850);
    expect(() => allocatePorts(CLAIMED, { pinned: { worker: 8797 } })).toThrow(/already claimed/);
    expect(() => allocatePorts(CLAIMED, { pinned: { worker: 9999 } })).toThrow(/outside/);
  });

  it('finds room below a high outlier instead of throwing past it', () => {
    // A port at the top of the vite range leaves nothing above it, so the fallback looks below.
    const claimed: ClaimedPorts = { ...CLAIMED, vite: [...CLAIMED.vite, PORT_RANGES.vite[1]] };
    const vite = allocatePorts(claimed).vite;
    const taken = new Set([...claimed.vite, ...RESERVED_PORTS]);
    expect(vite).toBeGreaterThanOrEqual(PORT_RANGES.vite[0]);
    expect(vite).toBeLessThanOrEqual(PORT_RANGES.vite[1]);
    expect(taken.has(vite) || taken.has(vite - 1) || taken.has(vite + 1)).toBe(false);
  });

  it('throws rather than silently colliding when a range is exhausted', () => {
    const [lo, hi] = PORT_RANGES.vite;
    const full = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    expect(() => allocatePorts({ worker: [], inspector: [], vite: full })).toThrow(/no free vite/);
  });
});

describe('deriveProductSpec', () => {
  it('derives a SIBLING staging root domain, never a subdomain', () => {
    // `staging.<zone>` has no Universal SSL, and `provision:domain` hard-fails on it.
    expect(deriveStagingZone('atlas-brief.dev')).toBe('atlas-brief-staging.dev');
    expect(deriveStagingZone('example.co.uk')).toBe('example-staging.co.uk');
    expect(deriveStagingZone('bare')).toBe('bare-staging');
  });

  it('picks PSL-safe auth rules on workers.dev and shared-domain rules elsewhere', () => {
    expect(spec({ host: 'workers-dev' })).toMatchObject({
      cookieStrategy: 'host-only',
      rpIdRule: 'full-host',
    });
    expect(spec({ host: 'custom-domain', zone: 'atlas-brief.dev' })).toMatchObject({
      cookieStrategy: 'shared-domain',
      rpIdRule: 'base-domain',
    });
  });

  it('camel-cases multi-word ids and derives the realm binding', () => {
    expect(toCamel('my-cool-app')).toBe('myCoolApp');
    expect(spec({ id: 'my-app' })).toMatchObject({
      camel: 'myApp',
      realm: 'my-app',
      authDbBinding: 'AUTH_DB_MY_APP',
      workerDir: 'my-app-app-worker',
    });
  });

  it('rejects inputs that would produce an invalid product', () => {
    expect(() => spec({ id: 'Bad-ID' })).toThrow(/lowercase slug/);
    expect(() => spec({ host: 'custom-domain', zone: undefined })).toThrow(/needs a zone/);
    expect(() => spec({ ownerVar: 'atlas-owners' })).toThrow(/owner env-var/);
  });

  it('refuses open-signup: no product may sign up openly', () => {
    expect(() => spec({ mode: 'open-signup' as never })).toThrow(/allowlist \| invite-only/);
    expect([...SCAFFOLD_MODES].sort()).toEqual(['allowlist', 'invite-only']);
  });

  it('defaults to allowlist, with an owner var named after the id', () => {
    const s = deriveProductSpec({
      id: 'my-app',
      name: 'My App',
      host: 'workers-dev',
      ports: PORTS,
    });
    expect(DEFAULT_SCAFFOLD_MODE).toBe('allowlist');
    expect(s.mode).toBe('allowlist');
    expect(s.ownerVar).toBe('MY_APP_OWNER_EMAILS');
    expect(spec({ ownerVar: 'ATLAS_OWNER_EMAIL' }).ownerVar).toBe('ATLAS_OWNER_EMAIL');
  });

  it('declares the invitations group for invite-only once that group exists', () => {
    const s = spec({ mode: 'invite-only' });
    if ((ROUTE_GROUPS as readonly string[]).includes('invitations')) {
      expect(s.routeGroups).toContain('invitations');
    } else {
      // Emitting it before the group exists would render a file that fails to typecheck.
      expect(s.routeGroups).not.toContain('invitations');
    }
  });
});

function parseRendered(source: string): unknown {
  const literal = source
    .replace(/^import type[^\n]*\n/m, '')
    .replace(/^\/\*\*[\s\S]*?\*\/\n/m, '')
    .replace(/^export const \w+: ProductManifestInput = /m, 'return ')
    .trim()
    .replace(/;$/, '');

  return new Function(literal)();
}

describe('renderProductManifest', () => {
  const MODES: readonly ScaffoldAccessMode[] = SCAFFOLD_MODES;
  const HOSTS: ScaffoldHost[] = ['workers-dev', 'custom-domain'];

  for (const mode of MODES) {
    for (const host of HOSTS) {
      it(`emits a schema-valid product for ${mode} on ${host}`, () => {
        const s = spec({
          mode,
          host,
          zone: host === 'custom-domain' ? 'atlas-brief.dev' : undefined,
        });
        const parsed = parseRendered(renderProductManifest(s));
        // The file the scaffolder writes must parse and validate, without tsc.
        expect(() => ProductManifestSchema.parse(parsed)).not.toThrow();

        const product = ProductManifestSchema.parse(parsed);
        expect(product.auth.signIn.mode).toBe(mode);
        expect(product.frontendWorker).toBe(s.workerDir);
        // The Vite origin must be trusted, or dev-server sign-in is rejected.
        expect(product.domains.local.extraTrustedOrigins).toEqual([
          `http://${s.id}-vite.localhost:${LOCAL_FRONT_DOOR_PORT}`,
        ]);
        expect(product.domains.local.apex).toBe(
          `http://${s.id}.localhost:${LOCAL_FRONT_DOOR_PORT}`
        );
        expect(product.domains.local).toMatchObject({ port: PORTS.worker, vitePort: PORTS.vite });
        if (host === 'custom-domain') {
          expect(product.domains.staging.zoneName).toBe('atlas-brief-staging.dev');
          expect(product.domains.production.wildcard).toBe('*.atlas-brief.dev');
          // A `wildcard` must state `trustSubdomainOrigins`, or `auth-origins:check` fails.
          for (const env of ['staging', 'production'] as const) {
            expect(product.domains[env].trustSubdomainOrigins).toBe(false);
          }
        } else {
          expect(product.domains.production.wildcard).toBeUndefined();
          // No wildcard, nothing to decide: the flag stays absent.
          expect(product.domains.production.trustSubdomainOrigins).toBeUndefined();
        }
      });
    }
  }

  it('emits an allowlist product when no mode or owner var is given', () => {
    const s = deriveProductSpec({ id: 'atlas', name: 'Atlas', host: 'workers-dev', ports: PORTS });
    const product = ProductManifestSchema.parse(parseRendered(renderProductManifest(s)));
    expect(product.auth.signIn).toEqual({
      mode: 'allowlist',
      ownerEmailEnvVar: 'ATLAS_OWNER_EMAILS',
    });
  });
});

describe('renderProductsBarrel', () => {
  it('sorts, and is byte-identical to what check C1 compares against', () => {
    const barrel = renderProductsBarrel(['notes', 'ledger', 'field-notes']);
    expect(barrel).toContain("import { ledger } from './ledger.js';");
    expect(barrel).toContain("import { fieldNotes } from './field-notes.js';");
    expect(barrel).toContain('[fieldNotes, ledger, notes]');
    // Idempotent regardless of input order.
    expect(renderProductsBarrel(['field-notes', 'ledger', 'notes'])).toBe(barrel);
  });

  it('breaks a list too long for one line the way Prettier does', () => {
    const barrel = renderProductsBarrel(['notes', 'ledger', 'field-notes', 'reading-list']);
    expect(barrel).toContain(
      'export const ALL_PRODUCTS: readonly ProductManifestInput[] = [\n' +
        '  fieldNotes,\n  ledger,\n  notes,\n  readingList,\n];\n'
    );
    for (const line of barrel.split('\n')) expect(line.length).toBeLessThanOrEqual(100);
  });
});

describe('renderSpaWorker', () => {
  const s = spec({ host: 'custom-domain', zone: 'atlas-brief.dev', mode: 'invite-only' });
  const files = renderSpaWorker(s);
  const get = (rel: string) => {
    const value = files.get(`workers/${s.workerDir}/${rel}`);
    if (value === undefined) throw new Error(`missing ${rel}`);
    return value;
  };

  it('emits the whole skeleton', () => {
    expect(files.size).toBe(26);
    for (const rel of ['wrangler.toml', 'package.json', 'worker/index.ts', 'src/App.tsx']) {
      expect(get(rel).length).toBeGreaterThan(0);
    }
  });

  it('documents the product in ONE file, carrying both halves', () => {
    // The emitted README must carry the invariants, not only a quick-start.
    expect(files.has(`workers/${s.workerDir}/CLAUDE.md`)).toBe(false);
    const readme = get('README.md');
    expect(readme).toContain('## Invariants and gotchas');
    expect(readme).toContain('X-Forwarded-Host');
  });

  it('is born with a theme layer, keyed consistently across all three files', () => {
    // A ThemeProvider is emitted: without one, `--primary-9` falls back to neutral grey.
    const boot = get('public/theme-boot.js');
    const theme = get('src/lib/theme.ts');
    const main = get('src/main.tsx');

    // The storage key cannot come from a shared provider: boot script and adapter must agree.
    const key = /THEME_MODE_STORAGE_KEY = '([^']+)'/.exec(theme)?.[1];
    expect(key).toBe(`${s.id}:theme-mode`);
    expect(boot).toContain(`localStorage.getItem('${key as string}')`);

    // The first `app-icons:check` after scaffolding is green, and the emitted suite runs it.
    const product = ProductManifestSchema.parse(parseRendered(renderProductManifest(s)));
    expect(product.themeStorage).toEqual({ storageKey: key, persist: 'mode-only' });
    expect(theme).toContain("persist: 'mode-only'");
    expect(boot).toBe(renderThemeBoot({ ...product.themeStorage, darkBackground: '#111111' }));
    expect(get('test/theme-boot.test.ts')).toContain(
      `import { ${s.camel}ThemeAdapter, ATLAS_DEFAULT_STATE } from '../src/lib/theme';`
    );

    // The seed must mirror the manifest's brand block, so the icon and app agree.
    expect(theme).toContain(`primaryHue: ${s.brand.hue}`);
    expect(theme).toContain(`lightness: ${s.brand.lightness}`);
    expect(theme).toContain(`chroma: ${s.brand.chroma}`);

    expect(main).toContain('bootTheme(');
    expect(main).toContain('<ThemeProvider');
  });

  it("skips Zod's eval probe before any schema is built, since the CSP blocks it", () => {
    expect(get('src/lib/zod-jitless.ts')).toContain('config({ jitless: true });');
    const main = get('src/main.tsx');
    expect(main.indexOf("import './lib/zod-jitless';")).toBe(main.indexOf('import '));
    const pkg = JSON.parse(get('package.json')) as { dependencies: Record<string, string> };
    expect(pkg.dependencies.zod).toBeTruthy();
  });

  it('gives every query the shared retry policy', () => {
    // The shared query policy never retries a 4xx or a 503.
    const main = get('src/main.tsx');
    expect(main).toContain("import { queryRetry } from '@workers/client-runtime/api';");
    expect(main).toContain('defaultOptions: { queries: { retry: queryRetry() } }');
    expect(main).not.toContain('new QueryClient()');
  });

  it('emits vitest configs that never retry a failed test', () => {
    // A retry turns a flaky test green, so the flake reaches nobody.
    for (const rel of ['vitest.config.ts', 'vitest.config.react.ts']) {
      expect(get(rel)).not.toMatch(/\bretry\s*:/);
    }
  });

  it('holds no floor over the worker shim, whose proxy logic spa-host covers', () => {
    // The shim has nothing istanbul counts, so a floor over it passes on 0 of 0.
    const worker = get('vitest.config.ts');
    expect(worker).toContain("include: ['worker/**/*.ts'],");
    expect(worker).not.toMatch(/\bthresholds\s*:/);
    expect(get('vitest.config.react.ts')).toMatch(/\bthresholds\s*:/);
  });

  it('orders the head so theme-boot.js can find the theme-color meta', () => {
    // theme-boot.js must come before the theme-color meta, or the first paint carries a light bar.
    const html = get('index.html');
    const meta = html.indexOf('<meta name="theme-color"');
    const script = html.indexOf('<script src="/theme-boot.js">');
    expect(meta).toBeGreaterThan(-1);
    expect(script).toBeGreaterThan(meta);

    // One theme-color tag with no `media`: a light/dark pair breaks every runtime update.
    expect(html.match(/<meta name="theme-color"/g)).toHaveLength(1);
    expect(/<meta name="theme-color"[^>]*\bmedia=/.test(html)).toBe(false);
  });

  it('keeps the three ports mutually consistent, as the oracles parse them', () => {
    // Uses check-product-wiring's own regexes, since a looser parser would prove nothing.
    const vite = get('vite.config.ts');
    expect(Number(/\bport:\s*(\d+)/.exec(vite)?.[1])).toBe(PORTS.vite);
    expect(Number(/apiProxyPort:\s*(\d+)/.exec(vite)?.[1])).toBe(PORTS.worker);

    const toml = get('wrangler.toml');
    expect(toml).toContain(`port = ${PORTS.worker}`);
    expect(toml).toContain(`inspector_port = ${PORTS.inspector}`);
    expect(get('test/proxy.test.ts')).toContain(`port: ${PORTS.worker},`);
    expect(get('e2e/screenshot.mjs')).toContain(`localhost:${PORTS.vite}`);
  });

  /**
   * The emitted harness must run, not only parse: `runScreenshots` needs `surfaces`
   * and `installMocks`.
   */
  it('emits a screenshot harness that runScreenshots can actually run', () => {
    const shot = get('e2e/screenshot.mjs');
    expect(shot).toContain('surfaces:');
    expect(shot).toContain('installMocks');
    expect(shot).not.toContain('routes:');
  });

  it('declares every script check C11 requires, and no test:e2e', () => {
    const pkg = JSON.parse(get('package.json')) as { scripts: Record<string, string> };
    for (const script of ['build', 'typecheck', 'test', 'test:react', 'test:react:coverage']) {
      expect(pkg.scripts[script]).toBeTruthy();
    }
    // `pnpm test` and a filtered run reach the React suite, not the worker proxy's alone.
    expect(pkg.scripts.test).toBe('pnpm run test:worker && pnpm run test:react');
    // Deploying is the root `pnpm run deploy`'s, never a workspace's.
    expect(pkg.scripts.deploy).toBeUndefined();
    // A `test:e2e` script puts a worker into CI's browser suites.
    expect(pkg.scripts['test:e2e']).toBeUndefined();
  });

  it('emits [assets] in every env (isSpaHost) and routes only for a custom domain', () => {
    const toml = get('wrangler.toml');
    expect(toml).toContain('[assets]');
    expect(toml).toContain('[env.production.assets]');
    expect(toml).toContain('[env.staging.assets]');
    expect(toml).toContain('pattern = "atlas-brief.dev/*"');
    expect(toml).toContain('pattern = "*.atlas-brief-staging.dev/*"');

    const devToml = renderSpaWorker(spec({ host: 'workers-dev' })).get(
      `workers/${s.workerDir}/wrangler.toml`
    ) as string;
    expect(devToml).not.toContain('[[env.production.routes]]');
    expect(devToml).toContain('workers_dev = true');
  });

  it("puts a workers.dev product on the account's subdomain unless given another", () => {
    const devSpec = spec({ host: 'workers-dev' });
    expect(devSpec.productionApex).toBe(workersDevApex('atlas-app'));
    expect(devSpec.stagingApex).toBe(workersDevApex('atlas-app-staging'));
    expect(spec({ host: 'workers-dev', accountSubdomain: 'other' }).productionApex).toBe(
      'https://atlas-app.other.workers.dev'
    );
  });

  it('names the staging/production workers after the workers.dev apex labels', () => {
    const devSpec = spec({ host: 'workers-dev' });
    expect(new URL(devSpec.productionApex).host.split('.')[0]).toBe(devSpec.workerName);
    expect(new URL(devSpec.stagingApex).host.split('.')[0]).toBe(devSpec.stagingWorkerName);
  });

  it('prefixes worker names, gateway bindings and workers.dev apexes with projectPrefix', () => {
    const prefixed = spec({ host: 'workers-dev', projectPrefix: 'acme' });
    expect(prefixed).toMatchObject({
      workerDir: 'atlas-app-worker',
      workerName: 'acme-atlas-app',
      stagingWorkerName: 'acme-atlas-app-staging',
      gatewayServiceName: 'acme-api-gateway-worker',
      stagingGatewayServiceName: 'acme-api-gateway-worker-staging',
      productionApex: workersDevApex('atlas-app', 'acme'),
      stagingApex: workersDevApex('atlas-app-staging', 'acme'),
    });
    const toml = renderSpaWorker(prefixed).get(
      `workers/${prefixed.workerDir}/wrangler.toml`
    ) as string;
    expect(toml).toContain('name = "acme-atlas-app"');
    expect(toml).toContain('name = "acme-atlas-app-staging"');
    expect(toml).toContain('service = "acme-api-gateway-worker"');
    expect(toml).toContain('service = "acme-api-gateway-worker-staging"');
  });

  it('derives the LoginForm descriptor from the access mode', () => {
    const form = get('src/components/LoginForm.tsx');
    expect(form).toContain("realm: 'atlas'");
    expect(form).toContain("productName: 'Atlas'");
    expect(form).toContain("signInMode: 'invite-only'");
    expect(form).not.toMatch(/allowRegistration|ownerRestricted/);
  });
});

// Prettier fixed point: every emitted file in `format:check`'s glob is already Prettier's output.

describe('emitted files are Prettier-exact', () => {
  const s = spec({ host: 'custom-domain', zone: 'atlas-brief.dev' });
  const files = [...renderProduct(s).entries()];
  const parserFor: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'babel',
    mjs: 'babel',
    json: 'json',
    md: 'markdown',
    css: 'css',
    html: 'html',
  };

  for (const [path, contents] of files) {
    const ext = path.split('.').pop() as string;
    const parser = parserFor[ext];
    if (!parser) continue;
    it(`${path} is already formatted`, async () => {
      const config = await resolveConfig(path).catch(() => null);
      expect(await format(contents, { ...config, parser })).toBe(contents);
    });
  }
});

describe('scaffoldPlan', () => {
  const rendered = new Map([
    ['a.ts', 'A'],
    ['b.ts', 'B'],
  ]);

  it('classifies absent files by mode', () => {
    const absent = new Map([
      ['a.ts', null],
      ['b.ts', null],
    ]);
    expect(scaffoldPlan(rendered, absent, 'write').map((e) => e.action)).toEqual([
      'created',
      'created',
    ]);
    expect(scaffoldPlan(rendered, absent, 'dry-run')[0].action).toBe('would-create');
    expect(scaffoldPlan(rendered, absent, 'check')[0].action).toBe('missing');
  });

  it('distinguishes identical from drifted contents', () => {
    const onDisk = new Map([
      ['a.ts', 'A'],
      ['b.ts', 'DIFFERENT'],
    ]);
    expect(scaffoldPlan(rendered, onDisk)).toEqual([
      { path: 'a.ts', action: 'present' },
      { path: 'b.ts', action: 'drift' },
    ]);
  });

  it('reports missing and drifted as failures, present as success', () => {
    const onDisk = new Map([
      ['a.ts', 'A'],
      ['b.ts', null],
    ]);
    expect(planFailures(scaffoldPlan(rendered, onDisk, 'check'))).toEqual([
      { path: 'b.ts', action: 'missing' },
    ]);
    expect(
      planFailures(
        scaffoldPlan(
          rendered,
          new Map([
            ['a.ts', 'A'],
            ['b.ts', 'B'],
          ])
        )
      )
    ).toEqual([]);
  });
});
