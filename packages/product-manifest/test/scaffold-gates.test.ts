/**
 * The gates a scaffolded product must pass that this package can hold on its own.
 * It reads no other workspace; the live-repo checks run in `scripts/gen/__tests__/`.
 */
import { describe, it, expect } from 'vitest';
import {
  alignRanges,
  collectDependencyRanges,
  d1DatabasesToCreate,
  deriveProductSpec,
  highestRange,
  renderAuthMigrationStep,
  renderDeployCondition,
  renderDeployStep,
  renderSpaWorker,
  residualSteps,
} from '../src/scaffold/index.js';

const spec = deriveProductSpec({
  id: 'zzgate',
  name: 'ZZ Gate',
  host: 'workers-dev',
  ports: { worker: 8899, inspector: 9299, vite: 5197 },
});
const files = renderSpaWorker(spec);
const get = (rel: string): string => {
  const value = files.get(`workers/${spec.workerDir}/${rel}`);
  if (value === undefined) throw new Error(`the scaffold renders no ${rel}`);
  return value;
};

// ---------------------------------------------------------------------------
// typecheck + tsconfig:check
// ---------------------------------------------------------------------------

describe('typecheck', () => {
  it('compiles the wide tsconfig.json, as tsconfig:check requires', () => {
    // tsconfig.build.json leaves test/ and the config files unchecked.
    const pkg = JSON.parse(get('package.json')) as { scripts: Record<string, string> };
    expect(pkg.scripts.typecheck).toBe('tsc -p tsconfig.json --noEmit');
  });

  it('reads @workers/client-config with allowJs', () => {
    // Without it the vite and vitest configs are TS7016.
    const own = JSON.parse(
      get('tsconfig.json')
        .split('\n')
        .filter((line) => !line.trim().startsWith('//'))
        .join('\n')
    ) as { compilerOptions: { allowJs?: boolean }; include: string[] };
    expect(own.compilerOptions.allowJs).toBe(true);
    expect(own.include).toContain('test');
  });

  it("declares the proxy suite's mainModule from wrangler.toml's main", () => {
    // Undeclared, `exports.default` in test/proxy.test.ts is a TS2339.
    const main = /^main = "([^"]+)"$/m.exec(get('wrangler.toml'))?.[1];
    expect(main).toBe('worker/index.ts');
    expect(get('test/env.d.ts')).toContain("mainModule: typeof import('../worker/index.js');");
  });

  it('types the session mock as a session, not null', () => {
    // A `vi.fn(() => ({ data: null }))` mock is typed `data: null`, so later mocks fail typecheck.
    const setup = get('test/setup-react.ts');
    expect(setup).toContain('const mockUseSession = createUseSessionMock();');
    expect(setup).toContain("from '@workers/client-runtime/test-kit'");
  });
});

// ---------------------------------------------------------------------------
// syncpack:check
// ---------------------------------------------------------------------------

describe('dependency ranges (syncpack:check)', () => {
  it('collects every range a package is declared with, once each', () => {
    const ranges = collectDependencyRanges([
      { dependencies: { vite: '^8.0.8' } },
      { devDependencies: { vite: '^8.3.0', react: '^19.2.5' } },
      { dependencies: { vite: '^8.3.0' } },
      {},
    ]);
    expect(ranges.get('vite')).toEqual(['^8.0.8', '^8.3.0']);
    expect(ranges.get('react')).toEqual(['^19.2.5']);
  });

  it('orders ranges by the version they name, whatever their operator', () => {
    expect(highestRange(['^8.0.8', '^8.3.0', '^8.2.9'])).toBe('^8.3.0');
    expect(highestRange(['~4.1.4', '~4.1.11'])).toBe('~4.1.11');
    expect(highestRange(['1.6.33', '1.6.9'])).toBe('1.6.33');
    expect(highestRange(['^2.0.0', '^10.0.0'])).toBe('^10.0.0');
    // A prerelease sorts below its release.
    expect(highestRange(['^1.0.0-beta.2', '^1.0.0'])).toBe('^1.0.0');
    expect(highestRange(['^1.0.0', '^1.0.0-beta.2'])).toBe('^1.0.0');
    // Not a semver range: nothing to order, so the template keeps its own.
    expect(highestRange(['workspace:*', 'catalog:'])).toBeNull();
    expect(highestRange([])).toBeNull();
  });

  it('takes the repo range where there is one, and the template range elsewhere', () => {
    const live = new Map([
      ['vite', ['^8.0.8', '^8.3.0']],
      ['@workers/shared', ['workspace:*']],
    ]);
    expect(
      alignRanges({ vite: '^7.0.0', '@workers/shared': 'workspace:*', fresh: '^1.0.0' }, live)
    ).toEqual({ vite: '^8.3.0', '@workers/shared': 'workspace:*', fresh: '^1.0.0' });
  });
});

// ---------------------------------------------------------------------------
// check:product-wiring — the printed checklist
// ---------------------------------------------------------------------------

describe('residualSteps', () => {
  const text = residualSteps(spec).join('\n');

  it('names every check a fresh scaffold fails, so no fix is left unprinted', () => {
    // The steps `check:product-wiring` reported for a fresh product, before any hand edit.
    // Without the realm's migration step (C25) its auth database deploys with no tables.
    for (const check of [
      'C2',
      'C3',
      'C6',
      'C7',
      'C12',
      'C13',
      'C24',
      'C25',
      'ci-test-split:check',
    ]) {
      expect(text, check).toContain(check);
    }
  });

  it('prints the YAML the oracle prints, from the same renderers', () => {
    const deploy = renderDeployStep({
      dir: spec.workerDir,
      workerName: spec.workerName,
      debugAuthToken: true,
    });
    for (const line of deploy.split('\n')) expect(text).toContain(line);
    for (const line of renderAuthMigrationStep(spec.realm).split('\n'))
      expect(text).toContain(line);
  });

  it('creates every realm database, the -dev one for the local block included', () => {
    for (const name of d1DatabasesToCreate(spec.realm)) {
      expect(text).toContain(`npx wrangler d1 create ${name}`);
    }
    expect(text).toContain(`npx wrangler d1 create auth-${spec.realm}-db-dev`);
  });

  it('adds the custom-domain step only for a custom domain', () => {
    expect(text).not.toContain('provision:domain');
    const custom = deriveProductSpec({
      id: 'zzgate',
      name: 'ZZ Gate',
      host: 'custom-domain',
      zone: 'zzgate.dev',
      ports: spec.ports,
    });
    expect(residualSteps(custom).join('\n')).toContain(
      'pnpm provision:domain -- --product zzgate --env production'
    );
  });
});

describe('workflow steps', () => {
  it('renders a staging-only deploy step, with no debug token', () => {
    const step = renderDeployStep({
      dir: 'zz-preview',
      workerName: 'zz-preview',
      stagingOnly: true,
    });
    expect(step.split('\n')[1]).toBe(
      "    if: ${{ inputs.environment == 'staging' && steps.plan.outputs.zz-preview != 'false' }}"
    );
    expect(step).not.toContain('debug-auth-token');
  });

  it('gates every deploy step on the plan, which an output it never printed passes', () => {
    const step = renderDeployStep({ dir: 'zz-app-worker', workerName: 'zz-app' });
    expect(step.split('\n')[1]).toBe("    if: ${{ steps.plan.outputs.zz-app-worker != 'false' }}");
    expect(renderDeployCondition({ dir: 'zz-app-worker' })).toBe(step.split('\n')[1].trim());
  });

  it('migrates the staging and production databases by their quoted names', () => {
    // C25 looks for exactly these quoted forms.
    const step = renderAuthMigrationStep('zzgate');
    expect(step).toContain("'auth-zzgate-db-staging'");
    expect(step).toContain("'auth-zzgate-db'");
    expect(step).toContain('id: auth-zzgate-migrations');
    expect(step).toContain('Run Auth Zzgate-Realm DB Migrations');
  });
});
