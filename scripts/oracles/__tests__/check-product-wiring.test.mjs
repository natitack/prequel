import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS } from '../../../packages/product-manifest/dist/index.js';
import { readAllWorkerConfigs } from '../../lib/wrangler-scan.mjs';
import { REPO, edit, fixtureTrees, link, mirror, runAsync, stage } from './oracle-fixture.mjs';

/**
 * Each case stages `check-product-wiring.mjs` into a mirror of the real tree, then edits one copy.
 * The unedited mirror must pass, which proves it complete. C8 edits a shim re-exporting `index.js`.
 */
const trees = fixtureTrees('product-wiring');
afterAll(trees.cleanup);

const GATEWAY_TOML = 'workers/api-gateway-worker/wrangler.toml';
const TOPOLOGY = 'config/product-topology.json';
const configs = readAllWorkerConfigs();
const [first] = PRODUCTS;
const app = first.frontendWorker;
const backend = 'notes-worker';
const owner = first.auth.signIn.ownerEmailEnvVar;
// The checks ask `includes(name)`, so a renamed name must not contain the original.
const renamed = `${owner.slice(0, -1)}_`;

const json = (change) => (text) => `${JSON.stringify(change(JSON.parse(text)), null, 2)}\n`;
const dropScript = (name) =>
  json((pkg) => ({ ...pkg, scripts: { ...pkg.scripts, [name]: undefined } }));
const replace = (from, to) => (text) => text.replaceAll(from, to);

/** A worker whose local D1 binding has its own name, and the production name to point it at. */
const d1Case = Object.values(configs)
  .flatMap((cfg) =>
    cfg.d1.local.map((local) => ({
      dir: cfg.dir,
      local,
      prod: cfg.d1.production.find((d) => d.binding === local.binding),
    }))
  )
  .find(({ local, prod }) => prod && local.databaseName !== prod.databaseName);
const realmBinding = `AUTH_DB_${first.auth.realm.toUpperCase()}`;

const database = JSON.parse(readFileSync(join(REPO, TOPOLOGY), 'utf8')).databases.find(
  (d) => d.local
);

const DIST = 'packages/product-manifest/dist/index.js';
const shim = (body) => () =>
  `export * from '${join(REPO, DIST)}';\nimport { PRODUCTS as REAL } from '${join(REPO, DIST)}';\n${body}\n`;

/** id → [file, edit] pairs that break exactly that rule family, plus the text its finding names. */
const CASES = {
  C1: {
    edits: [['packages/product-manifest/src/products/ghost.ts', () => 'export {};\n']],
    names: 'ghost',
  },
  C2: {
    edits: [[GATEWAY_TOML, replace(`binding = "${realmBinding}"`, `binding = "${realmBinding}S"`)]],
    names: realmBinding,
  },
  C3: { edits: [['workers/api-gateway-worker/src/env.ts', replace(owner, renamed)]], names: owner },
  C5: {
    edits: [
      [
        `workers/${app}/wrangler.toml`,
        replace(`\nport = ${first.domains.local.port}\n`, '\nport = 8999\n'),
      ],
    ],
    names: '[dev] port is 8999',
  },
  C7: { edits: [[TOPOLOGY, (text) => `${text}\n`]], names: 'stale' },
  C8: {
    edits: [[DIST, shim(`export const PRODUCTS = [...REAL, { ...REAL[0], id: 'twin' }];`)]],
    names: `"${first.maintenanceFlagKey}" is already used by "${first.id}"`,
  },
  C10: {
    edits: [
      [
        '.github/workflows/zz-fixture.yml',
        () =>
          ['a', 'b']
            .map(
              (j) =>
                `  ${j}:\n    steps:\n      - uses: actions/cache@v4\n        with:\n          path: ~/.cache/ms-playwright\n          key: playwright-same\n`
            )
            .join('')
            .replace(/^/, 'jobs:\n'),
      ],
    ],
    names: 'playwright-same is shared with zz-fixture.yml',
  },
  C11: {
    edits: [[`workers/${app}/package.json`, dropScript('test:react')]],
    names: 'missing script(s): test:react',
  },
  C12: {
    edits: [
      [
        'eslint.config.js',
        replace(`'workers/${backend}/**/*.ts'`, `'workers/${backend}-old/**/*.ts'`),
      ],
    ],
    names: `workers/${backend} has no ESLint block`,
  },
  C14: {
    edits: [
      [
        `workers/${backend}/wrangler.toml`,
        replace(
          `\nport = ${configs[backend].dev.port}\n`,
          `\nport = ${configs['api-gateway-worker'].dev.port}\n`
        ),
      ],
    ],
    names: `dev port ${configs['api-gateway-worker'].dev.port} is claimed by both`,
  },
  C16: {
    edits: [
      [
        `workers/${backend}/wrangler.toml`,
        replace(
          'preview_urls = false\nworkers_dev = false\n',
          'preview_urls = false\nworkers_dev = true\n'
        ),
      ],
    ],
    names: '[env.staging] sets workers_dev = true',
  },
  C17: {
    edits: [
      [
        `workers/${backend}/wrangler.toml`,
        (t) => t.replace('\npreview_urls = false\n', '\npreview_urls = true\n'),
      ],
    ],
    names: '[env.staging] leaves preview_urls true',
  },
  C18: {
    edits: [
      [
        `workers/${d1Case.dir}/wrangler.toml`,
        replace(
          `database_name = "${d1Case.local.databaseName}"`,
          `database_name = "${d1Case.prod.databaseName}"`
        ),
      ],
    ],
    names: `the top-level (LOCAL) ${d1Case.local.binding} binding names the PRODUCTION database`,
  },
  C19: {
    edits: [
      [
        `workers/${app}/index.html`,
        replace('</head>', '<link rel="icon" href="/ghost-icon.png" />\n</head>'),
      ],
    ],
    names: `references /ghost-icon.png, which does not exist in workers/${app}/public/`,
  },
  C21: {
    edits: [
      [
        `workers/${backend}/package.json`,
        json((pkg) => ({ ...pkg, scripts: { ...pkg.scripts, dev: 'wrangler dev' } })),
      ],
    ],
    names: '"dev" runs `wrangler dev` directly',
  },
  C22: {
    edits: [[`workers/${database.workerDir}/package.json`, dropScript('db:migrate:local')]],
    names: `owns the local database "${database.local}" but has no "db:migrate:local"`,
  },
  C23: {
    edits: [
      [
        TOPOLOGY,
        json((t) => ({
          ...t,
          ports: {
            ...t.ports,
            reserved: [{ ...t.ports.reserved[0], boundBy: 'nobody' }, ...t.ports.reserved.slice(1)],
          },
        })),
      ],
    ],
    names: 'has boundBy "nobody", which no consumer branches on',
  },
  C24: {
    edits: [[GATEWAY_TOML, replace(`  "${owner}",\n`, '')]],
    names: `[secrets] required lacks ${owner}`,
  },
  C26: {
    edits: [
      [
        GATEWAY_TOML,
        (text) =>
          text.replace(/^compatibility_date = "[^"]+"/m, 'compatibility_date = "2001-01-01"'),
      ],
    ],
    names: 'compatibility_date "2001-01-01" differs from the',
  },
};

function mirrorTree() {
  const root = trees.tree();
  stage(root, 'scripts/gen/gen-product-topology.mjs');
  const oracle = stage(root, 'scripts/oracles/check-product-wiring.mjs');
  mirror(root, 'workers', 1);
  mirror(root, 'packages', 1);
  for (const rel of [
    '.github',
    'config',
    'eslint.config.js',
    '.prettierrc',
    '.editorconfig',
    'scripts/db/reset-environment.ts',
  ]) {
    link(root, rel);
  }
  return { root, oracle };
}

async function wiring(edits = [], args = []) {
  const { root, oracle } = mirrorTree();
  for (const [rel, change] of edits) edit(root, rel, change);
  const r = await runAsync(process.execPath, [oracle, '--json', ...args], { cwd: root });
  return {
    code: r.code,
    findings: r.code === null ? [] : JSON.parse(r.stdout).findings,
    stderr: r.stderr,
  };
}

const results = {};
beforeAll(async () => {
  const withId = [
    [
      GATEWAY_TOML,
      replace(
        `binding = "${realmBinding}"\n`,
        `binding = "${realmBinding}"\ndatabase_id = "0123456789abcdef0123456789abcdef"\n`
      ),
    ],
  ];
  const queue = [
    ['accept', () => wiring()],
    ['withId', () => wiring(withId)],
    ...Object.entries(CASES).map(([key, { edits }]) => [key, () => wiring(edits)]),
  ];
  // Four at a time: the rest of the suite runs beside this file, on the same cores.
  const lane = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) results[next[0]] = await next[1]();
  };
  await Promise.all([lane(), lane(), lane(), lane()]);
}, 120_000);

const describeFinding = (f) => `[${f.id}] ${f.file} — ${f.message}`;

describe('check-product-wiring.mjs', () => {
  it('accepts the real tree, mirrored, with no finding at all', () => {
    expect(results.accept.findings.map(describeFinding)).toEqual([]);
    expect(results.accept.code).toBe(0);
  });

  it.each(Object.entries(CASES))(
    '%s refuses a tree that breaks it, naming what broke',
    (key, { id = key, names }) => {
      const { code, findings } = results[key];
      expect(code).toBe(1);
      const own = findings
        .filter((f) => f.id === id && f.severity === 'error')
        .map(describeFinding);
      expect(own.join('\n')).toContain(names);
    }
  );

  it('C2 refuses a committed database_id in every env block it appears in', () => {
    const pick = (r) =>
      r.findings.filter((f) => f.id === 'C2').map((f) => `${f.severity} ${f.message}`);
    expect(results.withId.code).toBe(1);
    expect(pick(results.withId)).toEqual(
      ['local', 'staging', 'production'].map((env) =>
        expect.stringMatching(
          new RegExp(`^error ${realmBinding} in \\[${env}\\] sets database_id = "0123456789abcdef`)
        )
      )
    );
  });
});
