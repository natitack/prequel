#!/usr/bin/env node

/**
 * Product-wiring oracle: is each product wired everywhere it must be? Every check is a static diff
 * between the manifest and a file that must agree with it; findings print their fix text.
 * Usage: `pnpm check:product-wiring -- [--only C2,C9] [--json]`.
 * Put a space in `--only C2`: `--only=C2` is ignored and runs every check.
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  PRODUCTS,
  authDbBindingName,
  publicSurfaces,
  realmsInUse,
  requiredSecretsForEnv,
} from '../../packages/product-manifest/dist/index.js';
import {
  d1DatabaseName,
  d1Header,
  renderProductsBarrel,
} from '../../packages/product-manifest/dist/scaffold/index.js';
import { ROOT, ENVS, isSpaHost, readAllWorkerConfigs } from '../lib/wrangler-scan.mjs';
import { scrapeVitePort, scrapeApiProxyPort, RESERVED_PORTS } from '../lib/ports.mjs';
import { secretsRequiredFindings } from '../lib/secrets-required.mjs';

const GATEWAY_DIR = 'api-gateway-worker';
const MANIFEST_SRC = 'packages/product-manifest/src';
const ENV_TS = `workers/${GATEWAY_DIR}/src/env.ts`;

const args = process.argv.slice(2);
const only = (() => {
  const idx = args.indexOf('--only');
  if (idx === -1) return null;
  return new Set(
    (args[idx + 1] ?? '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  );
})();
const asJson = args.includes('--json');

/**
 * @type {{
 *   id: string, product: string | null, file: string, message: string, fix: string | null,
 *   severity: 'error' | 'warn'
 * }[]}
 */
const findings = [];

function report(id, { product = null, file, message, fix = null, severity = 'error' }) {
  findings.push({ id, product, file, message, fix, severity });
}

const read = (relPath) => {
  try {
    return readFileSync(join(ROOT, relPath), 'utf8');
  } catch {
    return null;
  }
};

const enabled = (id) => !only || only.has(id);

// ---------------------------------------------------------------------------
// C1 — every product file is registered, and every registration resolves
// ---------------------------------------------------------------------------

/** The generated barrel, with the registry its entries must reach. */
const BARRELS = [
  { dir: 'products', render: renderProductsBarrel, registry: PRODUCTS, list: 'ALL_PRODUCTS' },
];

function checkC1() {
  for (const { dir, render, registry, list } of BARRELS) {
    const entrySrc = `${MANIFEST_SRC}/${dir}`;
    const barrelSrc = `${entrySrc}/index.ts`;
    const barrel = read(barrelSrc);
    const entryFiles = existsSync(join(ROOT, entrySrc))
      ? readdirSync(join(ROOT, entrySrc))
          .filter((f) => f.endsWith('.ts') && f !== 'index.ts')
          .map((f) => f.replace(/\.ts$/, ''))
          .sort()
      : [];

    // The barrel is generated, so drift is a byte-compare against the scaffolder's own renderer.
    const expected = render(entryFiles);
    if (barrel === null) {
      report('C1', {
        file: barrelSrc,
        message: `the generated ${dir} barrel is missing — the registry imports ${list} from it`,
        fix: 'pnpm gen:product -- --sync-barrel',
      });
    } else if (barrel !== expected) {
      const missing = entryFiles.filter((slug) => !barrel.includes(`'./${slug}.js'`));
      report('C1', {
        file: barrelSrc,
        message:
          missing.length > 0
            ? `${missing.join(', ')} exist in ${entrySrc} but are absent from the barrel — invisible to every consumer`
            : `the generated ${dir} barrel is stale`,
        fix: 'pnpm gen:product -- --sync-barrel',
      });
    }

    // The runtime half: every file on disk must reach the registry, which catches a renamed file.
    const registeredIds = new Set(registry.map((entry) => entry.id));
    for (const slug of entryFiles) {
      if (!registeredIds.has(slug)) {
        report('C1', {
          file: `${entrySrc}/${slug}.ts`,
          message: `is not present in the ${dir} registry at runtime — its id may differ from its filename, or its literal failed validation`,
          fix: `Check that ${entrySrc}/${slug}.ts exports an entry with id '${slug}', then: pnpm gen:product -- --sync-barrel`,
        });
      }
    }
  }
}

// C2 — every realm has an auth D1 binding in all three env blocks, bound by name alone
// `wrangler deploy` provisions a database by name and binds it, so a committed `database_id`
// names one account's database and breaks every other account's deploy.
// At runtime a missing binding is a per-product 503, scoped to that product.

function checkC2(configs) {
  const gateway = configs[GATEWAY_DIR];
  const tomlPath = `workers/${GATEWAY_DIR}/wrangler.toml`;
  if (!gateway) {
    report('C2', { file: tomlPath, message: 'the api-gateway worker has no wrangler.toml' });
    return;
  }

  const expected = new Map(realmsInUse().map((realm) => [authDbBindingName(realm), realm]));

  for (const realm of realmsInUse()) {
    const binding = authDbBindingName(realm);
    const owner = PRODUCTS.find((p) => p.auth.realm === realm);
    const missing = ENVS.filter((env) => !gateway.d1[env].some((d) => d.binding === binding));
    const present = ENVS.filter((env) => !missing.includes(env));

    if (missing.length > 0) {
      report('C2', {
        product: owner?.id ?? null,
        file: tomlPath,
        message:
          `realm "${realm}" has no ${binding} binding in [${missing.join('], [')}]` +
          (present.length ? ` (present in: ${present.join(', ')})` : ''),
        fix: missing.map((env) => bindingSnippet(env, realm, binding)).join('\n\n'),
      });
      continue;
    }

    for (const env of ENVS) {
      const db = gateway.d1[env].find((d) => d.binding === binding);
      if (db.databaseId !== null) {
        report('C2', {
          product: owner?.id ?? null,
          file: tomlPath,
          message: `${binding} in [${env}] sets database_id = "${db.databaseId}" — the repository carries no account's ids; wrangler provisions and binds the database by name`,
          fix: `Remove the database_id line from ${binding}'s [${env}] block in ${tomlPath}.`,
        });
      }
      if (db.databaseName !== d1DatabaseName(realm, env)) {
        report('C2', {
          product: owner?.id ?? null,
          file: tomlPath,
          message: `${binding} in [${env}] names database "${db.databaseName ?? '(none)'}", expected "${d1DatabaseName(realm, env)}" — the name is what wrangler provisions and finds it by`,
          fix: `Set database_name = "${d1DatabaseName(realm, env)}".`,
        });
      }
      if (db.migrationsDir !== 'migrations') {
        report('C2', {
          product: owner?.id ?? null,
          file: tomlPath,
          message: `${binding} in [${env}] must set migrations_dir = "migrations" (every realm shares the Better Auth schema)`,
        });
      }
    }
  }

  // A binding no realm claims is a typo, or a leftover from a removed product.
  for (const env of ENVS) {
    for (const db of gateway.d1[env]) {
      if (!db.binding.startsWith('AUTH_DB')) continue;
      if (expected.has(db.binding)) continue;
      report('C2', {
        file: tomlPath,
        message: `[${env}] binds ${db.binding}, which maps to no realm in the manifest (realms: ${realmsInUse().join(', ')})`,
        fix: `Either remove the binding or add the product that claims realm "${bindingToRealm(db.binding)}".`,
      });
    }
  }
}

const bindingToRealm = (binding) => binding.replace(/^AUTH_DB_?/, '').toLowerCase() || '(default)';

/** The block a missing binding needs: no id, since `wrangler deploy` provisions it by name. */
function bindingSnippet(env, realm, binding) {
  return [
    `  ${d1Header(env)}`,
    `  binding = "${binding}"`,
    `  database_name = "${d1DatabaseName(realm, env)}"`,
    '  migrations_dir = "migrations"',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// C3 — product-declared secrets are typed on the gateway Env
// ---------------------------------------------------------------------------

function checkC3() {
  const envTs = read(ENV_TS);
  if (envTs === null) {
    report('C3', { file: ENV_TS, message: 'cannot be read' });
    return;
  }
  for (const product of PRODUCTS) {
    for (const name of productSecretNames(product)) {
      if (!envTs.includes(name)) {
        report('C3', {
          product: product.id,
          file: ENV_TS,
          message: `${name} is declared in the manifest but is not typed on Env`,
          fix: `Add to the Env interface in ${ENV_TS}:\n  ${name}?: string;`,
        });
      }
    }
  }
}

/** Env-var names (never values) a product's manifest entry declares. */
function productSecretNames(product) {
  const { signIn, email } = product.auth;
  const names = [];
  if ('ownerEmailEnvVar' in signIn && signIn.ownerEmailEnvVar) names.push(signIn.ownerEmailEnvVar);
  if (email?.fromEnvVar) names.push(email.fromEnvVar);
  if (email?.replyToEnvVar) names.push(email.replyToEnvVar);
  return names;
}

// ---------------------------------------------------------------------------
// C5 — the manifest and the serving worker's own config agree
// ---------------------------------------------------------------------------

function checkC5(configs) {
  for (const product of PRODUCTS) {
    const dir = product.frontendWorker;
    const cfg = configs[dir];
    if (!cfg) {
      report('C5', {
        product: product.id,
        file: `workers/${dir}/wrangler.toml`,
        message: `the manifest declares frontendWorker "${dir}" but that worker does not exist`,
        fix: `pnpm gen:product -- --id ${product.id} --name "${product.name}" …`,
      });
      continue;
    }
    if (!isSpaHost(cfg)) {
      report('C5', {
        product: product.id,
        file: `workers/${dir}/wrangler.toml`,
        message: `${dir} serves a product but declares no [assets] block — it cannot host a SPA`,
      });
    }

    // The local origins derive from the product id; ports come from the manifest's `vitePort`.
    const localPort = product.domains.local.port;
    if (cfg.dev.port !== localPort) {
      report('C5', {
        product: product.id,
        file: `workers/${dir}/wrangler.toml`,
        message: `[dev] port is ${cfg.dev.port ?? 'unset'} but the manifest's domains.local.port is ${localPort} — the front door would route ${product.domains.local.apex} to a port nothing serves`,
        fix: `Set [dev] port = ${localPort} (or change domains.local.port to match).`,
      });
    }

    checkVitePorts(product, dir, localPort);

    // A workers.dev host lives in the wrangler name, which can drift from the registry.
    for (const env of /** @type {const} */ (['staging', 'production'])) {
      const apex = product.domains[env].apex;
      if (!apex.endsWith('.workers.dev')) continue;
      const host = new URL(apex).host;
      const expected = host.split('.')[0];
      if (cfg.names[env] && cfg.names[env] !== expected) {
        report('C5', {
          product: product.id,
          file: `workers/${dir}/wrangler.toml`,
          message: `[env.${env}] name is "${cfg.names[env]}" but the manifest's ${env} apex is ${apex} (expects "${expected}")`,
        });
      }
    }
  }
}

function checkVitePorts(product, dir, localPort) {
  const viteConfigPath = `workers/${dir}/vite.config.ts`;
  // One reader for the Vite port, `scripts/lib/ports.mjs`, so the scrape is not repeated elsewhere.
  const vitePort = scrapeVitePort(dir);
  if (vitePort === null) return;

  // The Vite origin auth trusts is `<id>-vite.localhost`, routed to the manifest's `vitePort`.
  const declared = product.domains.local.vitePort;
  if (declared !== vitePort) {
    report('C5', {
      product: product.id,
      file: viteConfigPath,
      message: `the Vite dev server runs on ${vitePort} but the manifest's domains.local.vitePort is ${declared ?? 'unset'} — the front door would route ${product.id}-vite.localhost to a port nothing serves`,
      fix: `Set domains.local.vitePort: ${vitePort} in packages/product-manifest/src/products/${product.id}.ts, or change the Vite port.`,
    });
  }

  const apiProxyPort = scrapeApiProxyPort(dir);
  if (apiProxyPort && localPort && apiProxyPort !== localPort) {
    report('C5', {
      product: product.id,
      file: viteConfigPath,
      message: `apiProxyPort is ${apiProxyPort} but this product's worker serves ${localPort} — /api/* would proxy to the wrong product`,
    });
  }
}

// C8 — maintenance keys are unique and well-formed

function checkC8() {
  const seen = new Map();
  for (const product of PRODUCTS) {
    const key = product.maintenanceFlagKey;
    if (!/^maintenance:[a-z0-9:-]+$/.test(key)) {
      report('C8', {
        product: product.id,
        file: `${MANIFEST_SRC}/products/${product.id}.ts`,
        message: `maintenanceFlagKey "${key}" must match /^maintenance:[a-z0-9:-]+$/`,
      });
    }
    if (seen.has(key)) {
      report('C8', {
        product: product.id,
        file: `${MANIFEST_SRC}/products/${product.id}.ts`,
        message: `maintenanceFlagKey "${key}" is already used by "${seen.get(key)}" — one kill-switch would take down both products`,
      });
    }
    seen.set(key, product.id);
  }
}

// C10 — Playwright browser caches must not collide
// A shared cache key across jobs with different browser sets is first-writer-wins: one job's binary
// overwrites another's. A step whose key cannot be found is reported, never skipped.

function checkC10() {
  const dir = join(ROOT, '.github/workflows');
  if (!existsSync(dir)) return;
  const byKey = new Map();

  for (const file of readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
    const lines = read(`.github/workflows/${file}`)?.split(/\r?\n/) ?? [];
    lines.forEach((line, i) => {
      if (!line.includes('ms-playwright')) return;
      // Walk forward from `path:` to this step's `key:`; the next `- name:` bounds the search.
      let keyLine = null;
      for (let j = i + 1; j < lines.length; j++) {
        if (/^\s*-\s+(name|uses):/.test(lines[j])) break;
        if (/^\s*key:\s*\S/.test(lines[j])) {
          keyLine = lines[j];
          break;
        }
      }
      if (!keyLine) {
        report('C10', {
          file: `.github/workflows/${file}`,
          message: `the Playwright browser cache at line ${i + 1} has no \`key:\` this check can find, so it is not covered by the collision check`,
          fix: 'Keep `key:` inside the same step as `path:`, directly after it. Put any rationale ABOVE the step, not between the two.',
        });
        return;
      }
      const key = keyLine.replace(/^\s*key:\s*/, '').trim();
      const where = `${file}:${i + 1}`;
      const previous = byKey.get(key);
      if (previous && previous !== where) {
        report('C10', {
          file: `.github/workflows/${file}`,
          message: `Playwright cache key ${key} is shared with ${previous} — a job installing fewer browsers can clobber the other's binaries`,
          fix: 'Give each job a distinct key (include the job or matrix value, e.g. `playwright-${{ matrix.worker }}-...`).',
        });
      }
      byKey.set(key, previous ?? where);
    });
  }
}

// C11 — every SPA workspace exposes the scripts the root/CI scripts invoke

const REQUIRED_SPA_SCRIPTS = ['build', 'typecheck', 'test', 'test:react', 'test:react:coverage'];

function checkC11() {
  for (const surface of publicSurfaces()) {
    const pkgPath = `workers/${surface.worker}/package.json`;
    const raw = read(pkgPath);
    if (raw === null) continue; // C5 already reports the missing worker
    const scripts = JSON.parse(raw).scripts ?? {};
    const missing = REQUIRED_SPA_SCRIPTS.filter((s) => !scripts[s]);
    if (missing.length > 0) {
      report('C11', {
        product: surface.id,
        file: pkgPath,
        message: `missing script(s): ${missing.join(', ')} — turbo filters match by script name, so the workspace would be silently skipped`,
      });
    }
  }
}

// C12 — every worker is covered by a type-aware ESLint block

/**
 * A worker in the project service's scope with no type-aware rules block lints and passes,
 * while `no-floating-promises` never runs. The check reads the config as text, not by import.
 */
const C12_MARKER_RULE = '@typescript-eslint/no-floating-promises';

function checkC12(configs) {
  const eslintConfig = read('eslint.config.js');
  if (eslintConfig === null) return;
  for (const dir of Object.keys(configs)) {
    const pattern = `workers/${dir}/**/*.ts`;
    // Each `files:` glob occurrence is checked for the marker rule within a 2000-char window.
    let covered = false;
    for (
      let i = eslintConfig.indexOf(pattern);
      i !== -1;
      i = eslintConfig.indexOf(pattern, i + 1)
    ) {
      if (eslintConfig.slice(i, i + 2000).includes(C12_MARKER_RULE)) {
        covered = true;
        break;
      }
    }
    if (!covered) {
      report('C12', {
        file: 'eslint.config.js',
        message: `workers/${dir} has no ESLint block enabling ${C12_MARKER_RULE} — type-aware rules never run on it`,
        fix: `Add a block { files: ['${pattern}'], rules: { '${C12_MARKER_RULE}': 'error', ... } }. No languageOptions: the shared projectService already covers workers/*.`,
      });
    }
  }
}

// C14 — no two workers claim the same port

function checkC14(configs) {
  const claim = (kind, value, dir) => ({ kind, value, dir });
  const claims = [];
  for (const cfg of Object.values(configs)) {
    if (cfg.dev.port) claims.push(claim('dev port', cfg.dev.port, cfg.dir));
    if (cfg.dev.inspectorPort) claims.push(claim('inspector port', cfg.dev.inspectorPort, cfg.dir));
  }
  for (const surface of publicSurfaces()) {
    const port = scrapeVitePort(surface.worker);
    if (port === null) continue;
    claims.push(claim('vite port', port, surface.worker));
  }
  // Reserved ports (container and Vite +1 lanes) are excluded, or an allocator could hand one out.
  for (const reserved of RESERVED_PORTS) {
    claims.push(claim('reserved port', reserved.port, reserved.label));
  }

  // Cross-kind: a vite port equal to a worker port binds, then proxies to itself.
  const byValue = new Map();
  for (const c of claims) {
    const previous = byValue.get(c.value);
    if (previous && previous.dir !== c.dir && previous.kind !== c.kind) {
      report('C14', {
        file: `workers/${c.dir}/wrangler.toml`,
        message: `port ${c.value} is claimed as ${previous.kind} by ${previous.dir} AND as ${c.kind} by ${c.dir}`,
      });
    } else if (!previous) {
      byValue.set(c.value, c);
    }
  }

  const byKey = new Map();
  for (const c of claims) {
    const key = `${c.kind}:${c.value}`;
    const previous = byKey.get(key);
    if (previous) {
      report('C14', {
        file: `workers/${c.dir}/wrangler.toml`,
        message: `${c.kind} ${c.value} is claimed by both ${previous} and ${c.dir} — one of them will fail to start`,
      });
    } else {
      byKey.set(key, c.dir);
    }
  }
}

// C16 / C17 — the public surface each worker actually exposes
// Scope and inheritance were both wrong: SPA workers were skipped, and an absent key is not false.

// Public or private is decided by the manifest: a worker may be public on workers.dev in env E only
// when the surface declares E's apex on a `*.workers.dev` host. Every env block states both keys.

const DEPLOYED_ENVS = /** @type {const} */ (['staging', 'production']);

/** The product a worker directory serves, or null for a backend worker. */
const surfaceForWorker = (dir) => publicSurfaces().find((s) => s.worker === dir) ?? null;

/** A surface's apex hostname for `env`, or null when the manifest value is not a URL. */
function apexHost(surface, env) {
  try {
    return new URL(surface.apex[env]).hostname;
  } catch {
    return null;
  }
}

/** Whether a surface's apex for `env` is a workers.dev host. */
function isWorkersDevApex(surface, env) {
  return apexHost(surface, env)?.endsWith('.workers.dev') ?? false;
}

function checkPublicSurface(configs) {
  let pairs = 0;

  for (const [dir, cfg] of Object.entries(configs)) {
    const toml = `workers/${dir}/wrangler.toml`;
    const surface = surfaceForWorker(dir);

    for (const env of DEPLOYED_ENVS) {
      if (!cfg.hasEnvBlock[env]) continue;
      pairs++;

      if (enabled('C16')) {
        const want = surface ? isWorkersDevApex(surface, env) : false;
        const got = cfg.workersDev[env];
        const inherited =
          cfg.workersDev.local === null ? "wrangler's default" : String(cfg.workersDev.local);

        if (got === null) {
          report('C16', {
            product: surface?.id ?? null,
            file: toml,
            message:
              `[env.${env}] does not set workers_dev. It is an INHERITABLE key, so the ` +
              `top-level value (${inherited}) applies — absent is not false.`,
            fix: `Add to [env.${env}]:\n  workers_dev = ${want}`,
          });
        } else if (got !== want) {
          report('C16', {
            product: surface?.id ?? null,
            file: toml,
            message: want
              ? `[env.${env}] sets workers_dev = false, but ${surface.id}'s ${env} apex is ` +
                `${surface.apex[env]} — the app's own origin would not exist`
              : `[env.${env}] sets workers_dev = true, exposing ` +
                `${cfg.names[env]}.<account>.workers.dev. ` +
                (surface
                  ? `${surface.id}'s ${env} apex is ${surface.apex[env]}, so that origin ` +
                    `bypasses the zone (no WAF, no rate rules) and its Host header carries no tenant slug`
                  : 'this worker hosts no [assets] and is reachable only through service bindings'),
            fix: `Set workers_dev = ${want} in [env.${env}].`,
          });
        }
      }

      if (enabled('C17') && cfg.previewUrls[env] !== false) {
        report('C17', {
          product: surface?.id ?? null,
          file: toml,
          message:
            `[env.${env}] leaves preview_urls ` +
            (cfg.previewUrls[env] === null
              ? `unset (INHERITABLE — inherits ${cfg.previewUrls.local === null ? "wrangler's default" : String(cfg.previewUrls.local)})`
              : 'true') +
            ' — every deployed VERSION gets its own <version>-<worker>.workers.dev origin. ' +
            (surface
              ? 'That serves un-promoted code outside the zone and outside the maintenance gate.'
              : 'On a service-binding-only worker that is a direct origin onto the auth boundary, ' +
                'with no SPA host in front — so the CLIENT controls X-Forwarded-Host, X-Tenant-Slug ' +
                'and X-Debug-Token instead of stripAllProxyHeaders.'),
          fix: `Add to [env.${env}]:\n  preview_urls = false`,
        });
      }
    }
  }

  // Anti-vacuity floor: a traversal finding nothing must fail; two deployed envs are required.
  const floor = 2 * Object.keys(configs).length;
  if (pairs < floor) {
    report('C16', {
      file: 'scripts/oracles/check-product-wiring.mjs',
      message:
        `only ${pairs} worker/env pair(s) examined (expected >= ${floor}) — either a worker ` +
        'lost an env block or wrangler-scan stopped parsing it',
    });
  }
}

// C18 — the local wrangler block must not point at production resources
// The top-level block is the local environment. Miniflare shadows bindings by name, so
// `wrangler dev` is safe; a direct `wrangler d1 execute` or `wrangler r2` without --env is not.

function checkC18(configs) {
  for (const [dir, cfg] of Object.entries(configs)) {
    if (!cfg.hasEnvBlock.production) continue;
    const toml = `workers/${dir}/wrangler.toml`;

    const prodD1 = new Map(cfg.d1.production.map((b) => [b.binding, b.databaseName]));
    for (const local of cfg.d1.local) {
      if (!local.databaseName) continue;
      if (prodD1.get(local.binding) !== local.databaseName) continue;
      report('C18', {
        file: toml,
        message:
          `the top-level (LOCAL) ${local.binding} binding names the PRODUCTION database ` +
          `${local.databaseName}. Miniflare shadows it for \`wrangler dev\` and \`pnpm test\`, ` +
          'but any `wrangler d1 execute` without --env writes to production.',
        fix: `set database_name = "${local.databaseName}-dev" on the top-level [[d1_databases]] block in ${toml}`,
      });
    }

    const prodR2 = new Map(cfg.r2.production.map((b) => [b.binding, b.bucketName]));
    for (const local of cfg.r2.local) {
      if (!local.bucketName) continue;
      if (prodR2.get(local.binding) !== local.bucketName) continue;
      report('C18', {
        file: toml,
        message:
          `the top-level (LOCAL) ${local.binding} binding names the PRODUCTION bucket ` +
          `${local.bucketName} — any \`wrangler r2\` call without --env hits production objects.`,
        fix: `set bucket_name = "${local.bucketName}-dev" on the top-level [[r2_buckets]] block in ${toml}`,
      });
    }
  }
}

// C7 — the generated topology is current (delegated to its own generator)

async function checkC7() {
  const { spawnSync } = await import('node:child_process');
  const result = spawnSync(
    process.execPath,
    [join(ROOT, 'scripts/gen/gen-product-topology.mjs'), '--check'],
    { cwd: ROOT, encoding: 'utf8' }
  );
  if (result.status !== 0) {
    report('C7', {
      file: 'config/product-topology.json',
      message: 'stale — the manifest or a wrangler config changed without regenerating it',
      fix: 'pnpm gen:topology   # then commit config/product-topology.json',
    });
  }
}

// C19 — every asset a SPA references actually exists in its public/

/**
 * A 404 from the assets binding becomes a 200 with HTML, so a bad icon path is served as HTML.
 * `gen-app-icons.mjs --check` cannot see it: both sides come from one descriptor list.
 * It also guards `<script src="/theme-boot.js">`, which nothing else verifies.
 */
function checkC19() {
  for (const product of PRODUCTS) {
    const worker = product.frontendWorker;
    const publicDir = join(ROOT, 'workers', worker, 'public');
    const indexRel = `workers/${worker}/index.html`;
    const html = read(indexRel);
    if (html === null) {
      report('C19', {
        product: product.id,
        file: indexRel,
        message: 'missing — the SPA has no entry document',
      });
      continue;
    }

    /** Root-absolute URLs referenced by an HTML or JSON source. */
    const refs = new Map();
    for (const match of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
      refs.set(match[1], indexRel);
    }

    const manifestRel = `workers/${worker}/public/manifest.webmanifest`;
    const manifestRaw = read(manifestRel);
    if (manifestRaw !== null) {
      let parsed = null;
      try {
        parsed = JSON.parse(manifestRaw);
      } catch (error) {
        report('C19', {
          product: product.id,
          file: manifestRel,
          message: `is not valid JSON (${error instanceof Error ? error.message : error}). Chrome ignores a malformed manifest with only a console line.`,
          fix: 'pnpm run gen:app-icons',
        });
      }
      for (const icon of parsed?.icons ?? []) {
        if (typeof icon?.src === 'string' && icon.src.startsWith('/')) {
          refs.set(icon.src, manifestRel);
        }
      }
    }

    let checked = 0;
    for (const [url, source] of refs) {
      // Vite owns `/src/**` and rewrites it at build time, so it never reaches the asset server.
      if (url.startsWith('/src/')) continue;
      // A bare `/` is the SPA entry, which is index.html itself.
      if (url === '/') continue;
      const path = url.split(/[?#]/)[0];
      checked += 1;
      if (!existsSync(join(publicDir, path.slice(1)))) {
        report('C19', {
          product: product.id,
          file: source,
          message:
            `references ${url}, which does not exist in workers/${worker}/public/. ` +
            'spa-host answers a missing asset with index.html and HTTP 200, so this ' +
            'never 404s — it silently serves HTML where a binary belongs.',
          fix: 'pnpm run gen:app-icons   # or fix the path',
        });
      }
    }

    // Anti-vacuity floor: an index.html with no generated block must not pass with zero references.
    if (checked === 0) {
      report('C19', {
        product: product.id,
        file: indexRel,
        message:
          'references no root-absolute assets at all — the generated app-icon block is ' +
          'probably missing, so this check just passed vacuously',
        fix: 'pnpm run gen:app-icons',
      });
    }
  }
}

// C21 — a worker whose dev script bypasses scripts/dev/dev-worker.mjs
// A bare `wrangler dev` skips the dev-slot port offset, the `--var` port rewrite and the pinned
// `WRANGLER_REGISTRY_PATH`; without the last, two worktrees can bind each other's worker by name.

const DEV_WRAPPER = 'scripts/dev/dev-worker.mjs';
const DEV_SCRIPT_KEYS = ['dev', 'dev:worker', 'dev:worker-only'];

function checkC21(configs) {
  // Every worker with a wrangler.toml is in scope, so a new one needs no list entry.
  for (const dir of Object.keys(configs)) {
    const pkgPath = `workers/${dir}/package.json`;
    const raw = read(pkgPath);
    if (raw === null) continue;
    const scripts = JSON.parse(raw).scripts ?? {};

    for (const key of DEV_SCRIPT_KEYS) {
      const body = scripts[key];
      if (typeof body !== 'string') continue;
      // A script that only delegates to siblings is fine: each sibling is checked on its own.
      if (!/\bwrangler\s+dev\b/.test(body)) continue;
      if (body.includes(DEV_WRAPPER)) continue;

      report('C21', {
        file: pkgPath,
        message:
          `"${key}" runs \`wrangler dev\` directly instead of \`node ../../${DEV_WRAPPER}\` — ` +
          `so it ignores the dev-slot port offset and, worse, does not pin ` +
          `WRANGLER_REGISTRY_PATH, letting two worktrees cross-wire their service ` +
          `bindings and local D1 with nothing in either log to say so`,
        fix: `set "${key}": "node ../../${DEV_WRAPPER}" in ${pkgPath}`,
      });
    }
  }
}

// C22 — a database nothing can migrate locally
// `reset:local` runs `db:migrate:local` through `pnpm -r`, which skips a workspace that lacks it.
// Seeds are checked against `SEED_FILES`, since seeding is a policy choice, not a given.

function checkC22() {
  const topologyRaw = read('config/product-topology.json');
  if (topologyRaw === null) return; // C7 already reports a missing topology

  const databases = JSON.parse(topologyRaw).databases ?? [];
  const resetScript = read('scripts/db/reset-environment.ts') ?? '';

  for (const db of databases) {
    if (!db.local || !db.workerDir) continue;
    const pkgPath = `workers/${db.workerDir}/package.json`;
    const raw = read(pkgPath);
    if (raw === null) continue;
    const scripts = JSON.parse(raw).scripts ?? {};

    if (!scripts['db:migrate:local']) {
      report('C22', {
        file: pkgPath,
        message:
          `owns the local database "${db.local}" but has no "db:migrate:local" — ` +
          `\`pnpm run db:migrate:local\` silently SKIPS it, and \`reset:local\` wipes ` +
          `.wrangler/state before migrating, so the database ends up empty rather than reset`,
        fix:
          `add "db:migrate:local": "CI=true wrangler d1 migrations apply ${db.local} ` +
          `--local --persist-to .wrangler/state" to ${pkgPath}`,
      });
    }

    // A database named in reset-environment.ts's SEED_FILES must be seedable.
    if (resetScript.includes(`'${db.local}':`) && !scripts['db:seed:local']) {
      report('C22', {
        file: pkgPath,
        message:
          `reset-environment.ts lists a seed for "${db.local}", but this worker has ` +
          `no "db:seed:local" — the seed step would fail after the wipe`,
        fix: `add a "db:seed:local" script to ${pkgPath}`,
      });
    }
  }
}

// C23 — a reserved port claiming to belong to the dev stack when it does not
// `ports.reserved` is the allocator's set; `boundBy` is what the dev sweep filters on.
// Checks that `boundBy` is complete and known, and each `vite-fallback` is `vitePort + 1`.

const BOUND_BY = new Set(['vite-fallback', 'dev-stack', 'external']);

function checkC23() {
  const topologyRaw = read('config/product-topology.json');
  if (topologyRaw === null) return; // C7 already reports a missing topology
  const topology = JSON.parse(topologyRaw);
  const reserved = topology.ports?.reserved ?? [];
  const vitePorts = new Set((topology.spaWorkers ?? []).map((s) => s.vitePort).filter(Boolean));

  for (const entry of reserved) {
    const where = `reserved port ${entry?.port ?? '(no port)'}`;
    for (const field of ['port', 'label', 'boundBy', 'slotShifted']) {
      if (entry?.[field] === undefined || entry[field] === null || entry[field] === '') {
        report('C23', {
          file: 'scripts/lib/ports.mjs',
          message: `${where} has no "${field}" — dev-kill.sh filters on boundBy, and a missing one reads as null, which its \`!= "external"\` test INCLUDES`,
          fix: `give every RESERVED_PORTS entry port/label/boundBy/slotShifted, then \`pnpm run gen:topology\``,
        });
      }
    }
    if (entry?.boundBy && !BOUND_BY.has(entry.boundBy)) {
      report('C23', {
        file: 'scripts/lib/ports.mjs',
        message: `${where} has boundBy "${entry.boundBy}", which no consumer branches on — it would be swept by dev-kill.sh and skipped by dev-start.sh's preflight`,
        fix: `use one of: ${[...BOUND_BY].join(', ')}`,
      });
    }
    if (entry?.boundBy === 'vite-fallback' && !vitePorts.has(entry.port - 1)) {
      report('C23', {
        file: 'scripts/lib/ports.mjs',
        message: `${where} claims to be a Vite "+1" fallback, but ${entry.port - 1} is not any SPA's vitePort — nothing would ever fall back onto it`,
        fix: `reclassify it, or check the SPA's vite.config.ts port`,
      });
    }
  }
}

// C26 — every worker runs on one compatibility date
// Every worker shares one `compatibility_date`, moved for all at once so the runtimes agree.

const COMPAT_DATE = /^compatibility_date\s*=\s*"([^"]+)"/gm;

function checkC26(configs) {
  const dates = new Map();
  for (const dir of Object.keys(configs)) {
    const file = `workers/${dir}/wrangler.toml`;
    const found = [...(read(file) ?? '').matchAll(COMPAT_DATE)].map((m) => m[1]);
    if (found.length === 0) {
      report('C26', { file, message: 'sets no compatibility_date' });
      continue;
    }
    for (const date of found) dates.set(date, [...(dates.get(date) ?? []), file]);
  }
  if (dates.size <= 1) return;
  const [common] = [...dates].sort((a, b) => b[1].length - a[1].length)[0];
  for (const [date, files] of dates) {
    if (date === common) continue;
    for (const file of [...new Set(files)]) {
      report('C26', {
        file,
        message: `compatibility_date "${date}" differs from the "${common}" every other worker runs on`,
        fix: `Move every worker's compatibility_date together, to one date, after reading the flag changelog between them.`,
      });
    }
  }
}

// C24 — every worker's `[secrets] required` names what it reads, and nothing that breaks a deploy.
// The rules live beside the pure check in scripts/lib/secrets-required.mjs.

function checkC24(configs) {
  const gatewayNeeds = new Set([
    ...ENVS.flatMap((env) => requiredSecretsForEnv(env).map((secret) => secret.name)),
    ...PRODUCTS.flatMap(productSecretNames),
  ]);
  const findings = secretsRequiredFindings(configs, { gatewayDir: GATEWAY_DIR, gatewayNeeds });
  for (const finding of findings) report('C24', finding);
}

// ---------------------------------------------------------------------------

async function main() {
  const configs = readAllWorkerConfigs();

  if (enabled('C1')) checkC1();
  if (enabled('C2')) checkC2(configs);
  if (enabled('C3')) checkC3();
  if (enabled('C5')) checkC5(configs);
  if (enabled('C7')) await checkC7();
  if (enabled('C8')) checkC8();
  if (enabled('C10')) checkC10();
  if (enabled('C11')) checkC11();
  if (enabled('C12')) checkC12(configs);
  if (enabled('C14')) checkC14(configs);
  if (enabled('C16') || enabled('C17')) checkPublicSurface(configs);
  if (enabled('C18')) checkC18(configs);
  if (enabled('C19')) checkC19();
  if (enabled('C21')) checkC21(configs);
  if (enabled('C22')) checkC22();
  if (enabled('C23')) checkC23();
  if (enabled('C24')) checkC24(configs);
  if (enabled('C26')) checkC26(configs);

  const errors = findings.filter((f) => f.severity === 'error');

  if (asJson) {
    console.log(JSON.stringify({ findings }, null, 2));
    process.exit(errors.length > 0 ? 1 : 0);
  }

  if (findings.length === 0) {
    console.log(
      `check:product-wiring — every product is fully wired (${PRODUCTS.length} products, ${realmsInUse().length} realms).`
    );
    return;
  }

  console.error(`✗ check:product-wiring — ${findings.length} problem(s)\n`);
  // Grouped by product, so one missing product reads as one task, not N failures in a dozen files.
  const groups = new Map();
  for (const f of findings) {
    const key = f.product ?? '(repo-wide)';
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  for (const [product, group] of groups) {
    console.error(`── ${product} ${'─'.repeat(Math.max(0, 68 - product.length))}\n`);
    for (const f of group) {
      const mark = f.severity === 'warn' ? '⚠' : '✗';
      console.error(`  ${mark} [${f.id}] ${f.file} — ${f.message}\n`);
      if (f.fix) console.error(`${indent(f.fix, 8)}\n`);
    }
  }
  console.error(
    `${errors.length} error(s), ${findings.length - errors.length} warning(s).\n` +
      'Docs: docs/adding-a-product.md'
  );
  if (errors.length > 0) process.exit(1);
}

const indent = (text, spaces) =>
  text
    .split('\n')
    .map((l) => ' '.repeat(spaces) + l)
    .join('\n');

await main();
