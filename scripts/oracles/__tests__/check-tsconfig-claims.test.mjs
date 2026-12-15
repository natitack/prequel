import { afterAll, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { REPO, fixtureTrees, runAsync, track, write } from './oracle-fixture.mjs';

/**
 * `check-tsconfig-claims.mjs` takes its repository from `git rev-parse` in its
 * working directory, so each case is a fresh repository holding one emitting
 * package. Every spawn loads `typescript`, so the cases run concurrently.
 */
const ORACLE = join(REPO, 'scripts/oracles/check-tsconfig-claims.mjs');
const trees = fixtureTrees('tsconfig-claims');
afterAll(trees.cleanup);

const json = (value) => JSON.stringify(value);
const TREE = {
  'tsconfig.json': json({ files: [], include: [] }),
  'turbo.json': json({ tasks: { build: { outputs: ['dist/**'] } } }),
  'config/tsconfig-oracle.json': json({ unclaimed: [] }),
  'eslint.config.js': "export default [{ ignores: ['packages/a/scratch/**'] }];\n",
  'packages/a/package.json': json({
    scripts: { build: 'tsc -p tsconfig.build.json', typecheck: 'tsc -p tsconfig.json --noEmit' },
  }),
  'packages/a/tsconfig.json': json({ compilerOptions: { noEmit: true }, include: ['src', 'test'] }),
  'packages/a/tsconfig.build.json': json({
    compilerOptions: {
      outDir: './dist',
      incremental: true,
      tsBuildInfoFile: './dist/.tsbuildinfo',
    },
    include: ['src'],
  }),
  'packages/a/src/index.ts': 'export const a = 1;\n',
  'packages/a/test/a.test.ts': "import { a } from '../src/index';\nexport const b = a;\n",
};

async function claims(changes = {}) {
  const root = trees.tree();
  for (const [rel, text] of Object.entries({ ...TREE, ...changes })) write(root, rel, text);
  track(root);
  return runAsync(process.execPath, [ORACLE], { cwd: root });
}

describe.concurrent('check-tsconfig-claims.mjs', () => {
  it('accepts a package whose every file is claimed, whose buildinfo travels with dist', async () => {
    const r = await claims();
    expect(r.code).toBe(0);
    expect(r.out).toContain('✅ 2 tracked .ts/.tsx claimed by their own workspace tsconfig.json');
  });

  it('C refuses a file its workspace tsconfig.json no longer claims', async () => {
    const r = await claims({ 'packages/a/tsconfig.json': json({ include: ['src'] }) });
    expect(r.code).toBe(1);
    expect(r.out).toContain('❌ packages/a/test/a.test.ts is claimed by no tsconfig.json.');
    expect(r.out).toContain('walk: packages/a/tsconfig.json -> tsconfig.json');
  });

  it('C refuses a ledger exception whose eslint ignore is gone', async () => {
    const r = await claims({
      'packages/a/scratch/try.ts': 'export {};\n',
      'config/tsconfig-oracle.json': json({
        unclaimed: [{ glob: 'packages/a/scratch/**', eslintIgnore: 'packages/a/gone/**' }],
      }),
    });
    expect(r.code).toBe(1);
    expect(r.out).toContain('exception `packages/a/scratch/**` no longer justifies itself');
  });

  it('refuses a repo-root tsconfig.json that claims files', async () => {
    const r = await claims({ 'tsconfig.json': json({ include: ['packages/**/*'] }) });
    expect(r.code).toBe(1);
    expect(r.out).toContain('❌ The repo-root tsconfig.json claims 2 file(s); it must claim none.');
  });

  it('B refuses an emitting build that keeps its buildinfo outside the cached dist', async () => {
    const r = await claims({
      'packages/a/tsconfig.build.json': json({
        compilerOptions: { outDir: './dist', incremental: true, tsBuildInfoFile: './.tsbuildinfo' },
        include: ['src'],
      }),
    });
    expect(r.code).toBe(1);
    expect(r.out).toContain(
      '❌ packages/a/tsconfig.build.json emits into `dist/` but keeps its buildinfo at ./.tsbuildinfo.'
    );
  });

  it('T refuses a typecheck that compiles the narrow emit config', async () => {
    const r = await claims({
      'packages/a/package.json': json({
        scripts: {
          build: 'tsc -p tsconfig.build.json',
          typecheck: 'tsc -p tsconfig.build.json --noEmit',
        },
      }),
    });
    expect(r.code).toBe(1);
    expect(r.out).toContain(
      "❌ packages/a's `typecheck` compiles tsconfig.build.json, not its tsconfig.json."
    );
  });
});
