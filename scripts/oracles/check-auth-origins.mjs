#!/usr/bin/env node
/**
 * Every origin a product serves must be one its auth accepts: a wildcard routed to the worker
 * but not in `trustedOrigins` answers 403 INVALID_ORIGIN to any browser. A cookieless probe
 * cannot see it, since Better Auth checks origins only for cookie-bearing requests.
 */
import { pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Environments with a public surface; `local` has no wildcard and is exempt. */
const ENVS = ['staging', 'production'];

function parseArgs(argv) {
  const opts = { json: false, manifest: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '--manifest') opts.manifest = argv[++i];
    else if (a.startsWith('--manifest=') || a.startsWith('--json=')) {
      console.error(`Use a space, not '=':  ${a.split('=')[0]} <value>`);
      process.exit(2);
    } else {
      console.error(`Unknown argument: ${a}`);
      process.exit(2);
    }
  }
  return opts;
}

/** The built manifest, or the `--manifest` test seam, which only changes what is inspected. */
async function loadManifest(manifestPath) {
  const target = manifestPath
    ? resolve(process.cwd(), manifestPath)
    : join(REPO_ROOT, 'packages/product-manifest/dist/index.js');
  try {
    return await import(pathToFileURL(target).href);
  } catch (err) {
    console.error(`Could not load the product manifest from ${target}\n  ${err.message}`);
    console.error('\nFix: pnpm --filter @workers/product-manifest run build');
    process.exit(2);
  }
}

/** The origin-form pattern a domain's wildcard must produce. */
function wildcardOrigin(domain) {
  return `${new URL(domain.apex).protocol}//${domain.wildcard}`;
}

// A1 requires a stated `trustSubdomainOrigins`; A2 trusts the wildcard origin iff it is true.
// A3 refuses a bare-host wildcard: Better Auth matches it on the host, so it also trusts http://.
function main(products, deriveAuthConfig) {
  const findings = [];
  const add = (id, product, env, message, fix) => findings.push({ id, product, env, message, fix });

  let pairs = 0;
  for (const product of products) {
    for (const env of ENVS) {
      const domain = product.domains?.[env];
      if (!domain) continue;
      pairs++;

      const trusted = deriveAuthConfig(product, env).trustedOrigins;

      // Runs for every product: `extraTrustedOrigins` can carry a bare-host wildcard by hand.
      for (const entry of trusted) {
        if (entry.includes('*') && !entry.includes('://')) {
          add(
            'A3',
            product.id,
            env,
            `trustedOrigins contains the bare-host wildcard '${entry}', which Better Auth matches against the HOST — so it trusts http:// as well as https://`,
            `Write it in origin form: '${new URL(domain.apex).protocol}//${entry}'.`
          );
        }
      }

      if (!domain.wildcard) continue;
      const want = wildcardOrigin(domain);

      if (typeof domain.trustSubdomainOrigins !== 'boolean') {
        add(
          'A1',
          product.id,
          env,
          `domains.${env} routes '${domain.wildcard}' but does not state trustSubdomainOrigins, so whether those hosts may sign in was never decided`,
          `Add trustSubdomainOrigins: true (tenants sign in on their own subdomain) or false (they do not) to domains.${env} in packages/product-manifest/src/products/${product.id}.ts.`
        );
        continue;
      }

      const has = trusted.includes(want);
      if (domain.trustSubdomainOrigins && !has) {
        add(
          'A2',
          product.id,
          env,
          `domains.${env} sets trustSubdomainOrigins: true but the derived trustedOrigins does not contain '${want}' (it is [${trusted.join(', ')}])`,
          `deriveAuthConfig no longer honours the flag — see packages/product-manifest/src/derive.ts.`
        );
      }
      if (!domain.trustSubdomainOrigins && has) {
        add(
          'A2',
          product.id,
          env,
          `domains.${env} sets trustSubdomainOrigins: false yet '${want}' is trusted anyway`,
          `Remove it from extraTrustedOrigins, or set trustSubdomainOrigins: true if that is the intent.`
        );
      }
    }
  }

  // Anti-vacuity: every check above loops, so an empty product list would pass them all.
  if (pairs === 0) {
    console.error(
      `No (product, environment) pairs found — ${products.length} product(s), envs ${ENVS.join('/')}.\n` +
        'The manifest shape changed and this check is inert until it is fixed.'
    );
    process.exit(2);
  }

  return { findings, pairs };
}

const opts = parseArgs(process.argv.slice(2));
const mod = await loadManifest(opts.manifest);
const products = mod.PRODUCTS ?? [];
if (typeof mod.deriveAuthConfig !== 'function') {
  console.error('The manifest module exports no deriveAuthConfig — this check is inert.');
  process.exit(2);
}
const { findings, pairs } = main(products, mod.deriveAuthConfig);

if (opts.json) {
  // process.exitCode, not exit(): exit() can truncate a piped --json stdout.
  console.log(JSON.stringify({ findings, pairs }, null, 2));
  process.exitCode = findings.length ? 1 : 0;
} else if (findings.length === 0) {
  console.log(
    `✓ auth origins OK — every routed origin is a trusted auth origin (${pairs} product×env pair(s) checked).`
  );
} else {
  console.error(`✗ auth-origins:check — ${findings.length} problem(s)\n`);
  for (const f of findings) {
    console.error(`  ✗ [${f.id}] ${f.product} (${f.env}) — ${f.message}`);
    console.error(`      Fix: ${f.fix}\n`);
  }
  console.error(
    'A product must not serve its SPA on an origin its own auth rejects: better-auth\n' +
      'answers 403 INVALID_ORIGIN to any cookie-bearing browser there. See docs/oracles.md#auth-origins.'
  );
  process.exitCode = 1;
}
