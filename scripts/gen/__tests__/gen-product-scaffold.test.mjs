/**
 * What `pnpm gen:product` writes passes the gates, held against the live repo: every case reads
 * other workspaces. The templates' self-contained rules are in packages/product-manifest/test/scaffold-gates.test.ts.
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../../../packages/product-manifest/dist/index.js';
import {
  deriveProductSpec,
  highestRange,
  renderSpaWorker,
} from '../../../packages/product-manifest/dist/scaffold/index.js';
import { codeOnly, codeOnlyFor } from '../../lib/code-only.mjs';
import { liveDependencyRanges } from '../gen-product.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const workerFile = (dir, rel) => join(REPO, 'workers', dir, rel);

/** The live SPA workers: each product's `frontendWorker`. */
const LIVE_SPAS = PRODUCTS.map((p) => p.frontendWorker);

const spec = deriveProductSpec({
  id: 'zzgate',
  name: 'ZZ Gate',
  host: 'workers-dev',
  ports: { worker: 8899, inspector: 9299, vite: 5197 },
});
// The ranges the generator itself reads, by the generator's own function.
const LIVE_RANGES = liveDependencyRanges(spec.workerDir);
const files = renderSpaWorker(spec, { dependencyRanges: LIVE_RANGES });
const get = (rel) => {
  const value = files.get(`workers/${spec.workerDir}/${rel}`);
  if (value === undefined) throw new Error(`the scaffold renders no ${rel}`);
  return value;
};
const pkg = JSON.parse(get('package.json'));
const declared = { ...pkg.dependencies, ...pkg.devDependencies };

it('has live SPA workers to pin against', () => {
  // Anti-vacuity: with none, every pin below would pass by holding nothing.
  expect(LIVE_SPAS.length).toBeGreaterThan(0);
  for (const dir of LIVE_SPAS) expect(existsSync(workerFile(dir, 'package.json')), dir).toBe(true);
});

describe('typecheck, pinned to every live SPA worker', () => {
  it('runs the same typecheck script', () => {
    for (const dir of LIVE_SPAS) {
      expect(readJson(workerFile(dir, 'package.json')).scripts.typecheck, dir).toBe(
        pkg.scripts.typecheck
      );
    }
  });

  it('reads @workers/client-config with allowJs', () => {
    for (const dir of LIVE_SPAS) {
      const live = JSON.parse(
        codeOnly(readFileSync(workerFile(dir, 'tsconfig.json'), 'utf8'), 'js')
      );
      expect(live.compilerOptions.allowJs, dir).toBe(true);
    }
  });

  it("declares the proxy suite's mainModule the same way", () => {
    const code = (text) => codeOnlyFor(text, 'env.d.ts').trim();
    for (const dir of LIVE_SPAS) {
      expect(code(get('test/env.d.ts')), dir).toBe(
        code(readFileSync(workerFile(dir, 'test/env.d.ts'), 'utf8'))
      );
    }
  });

  /**
   * Typechecks the rendered tree against a live SPA worker's dependencies, symlinked in.
   * Catches TS2322 from a `null`-typed session mock and TS7016 from a config with no `allowJs`.
   */
  it('renders a tree its own typecheck passes', { timeout: 240_000 }, () => {
    const names = Object.keys(declared);
    const host = LIVE_SPAS.find((dir) => {
      const live = readJson(workerFile(dir, 'package.json'));
      const has = { ...live.dependencies, ...live.devDependencies };
      return (
        names.every((name) => name in has) &&
        existsSync(workerFile(dir, 'node_modules/@typescript/native/bin/tsc'))
      );
    });
    expect(host, 'no installed live SPA worker declares every scaffold dependency').toBeDefined();

    // Two levels deep, so the tsconfig's `../../node_modules/.cache` lands inside it.
    const root = mkdtempSync(join(tmpdir(), 'scaffold-typecheck-'));
    try {
      const dir = join(root, 'workers', spec.workerDir);
      for (const [path, contents] of files) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), contents);
      }
      symlinkSync(workerFile(host, 'node_modules'), join(dir, 'node_modules'));

      const [bin, ...args] = pkg.scripts.typecheck.split(' ');
      expect(bin).toBe('tsc');
      let output = '';
      try {
        execFileSync(
          process.execPath,
          [join(dir, 'node_modules/@typescript/native/bin/tsc'), ...args],
          {
            cwd: dir,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
          }
        );
      } catch (error) {
        output = String(error.stdout || error);
      }
      expect(output).toBe('');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('dependency ranges (syncpack:check)', () => {
  it('declares no range below the highest one the repo declares for the package', () => {
    // syncpack's default group: every workspace declares the highest range.
    expect(LIVE_RANGES.size).toBeGreaterThan(0);
    for (const [name, range] of Object.entries(declared)) {
      const highest = highestRange([...(LIVE_RANGES.get(name) ?? []), range]);
      if (highest === null) continue;
      expect(range, name).toBe(highest);
    }
  });
});

describe('declared dependencies (knip)', () => {
  /** Package name of a module specifier: `@scope/name/sub` -> `@scope/name`. */
  const packageOf = (specifier) =>
    specifier
      .split('/')
      .slice(0, specifier.startsWith('@') ? 2 : 1)
      .join('/');

  const specifiers = new Set();
  for (const contents of files.values()) {
    for (const match of contents.matchAll(
      /(?:from\s+|import\s*\(?\s*|@import\s+)'([^'./][^']*)'/g
    )) {
      specifiers.add(packageOf(match[1]));
    }
  }
  const binaries = new Set(Object.values(pkg.scripts).flatMap((script) => script.split(/\s+/)));
  const tsconfig = files.has(`workers/${spec.workerDir}/tsconfig.json`);
  const tsTypes = JSON.parse(get('tsconfig.build.json')).compilerOptions.types.map(packageOf);
  const coverageProvider = /provider:\s*'([^']+)'/.exec(get('vitest.config.ts'))?.[1];
  const reactEnvironment = /environment:\s*'([^']+)'/.exec(
    readFileSync(join(REPO, 'packages/client-config/vitest.js'), 'utf8')
  )?.[1];

  const peers = new Set();
  for (const dir of readdirSync(join(REPO, 'packages'))) {
    const path = join(REPO, 'packages', dir, 'package.json');
    if (!existsSync(path)) continue;
    const manifest = readJson(path);
    if (!specifiers.has(manifest.name)) continue;
    for (const peer of Object.keys(manifest.peerDependencies ?? {})) peers.add(peer);
  }

  const used = (name) =>
    specifiers.has(name) ||
    binaries.has(name) ||
    // `tsc` is the native build; `typescript` is the 6.0 API knip and type-aware ESLint load.
    (name === '@typescript/native' && binaries.has('tsc')) ||
    (name === 'typescript' && tsconfig) ||
    tsTypes.includes(name) ||
    peers.has(name) ||
    name === `@vitest/coverage-${coverageProvider}` ||
    name === reactEnvironment ||
    (name.startsWith('@types/') && used(name.slice('@types/'.length)));

  it('declares only what a fresh shell uses', () => {
    // A declared dependency that nothing imports fails knip.
    expect(Object.keys(declared).filter((name) => !used(name))).toEqual([]);
  });

  it('declares everything a fresh shell imports', () => {
    const undeclared = [...specifiers].filter(
      (name) => !(name in declared) && name !== 'cloudflare:workers'
    );
    expect(undeclared).toEqual([]);
  });
});
