/** Assembles a product's file tree and diffs it against disk. */

import type { ProductSpec } from './spec.js';
import { renderProductManifest } from './manifest.js';
import {
  renderApp,
  renderAppTest,
  renderAuthClient,
  renderGitignore,
  renderIndexCss,
  renderIndexHtml,
  renderLoginForm,
  renderLoginFormTest,
  renderMain,
  renderThemeBoot,
  renderThemeBootTest,
  renderThemeLib,
  renderPackageJson,
  renderProxyTest,
  renderReactVitestConfig,
  renderReadme,
  renderScreenshot,
  renderSetupReact,
  renderTestEnv,
  renderTsconfig,
  renderTsconfigBuild,
  renderViteConfig,
  renderWorkerIndex,
  renderWorkerVitestConfig,
  renderWranglerToml,
  renderZodJitless,
  type RenderOptions,
} from './spa.js';

/**
 * Every file in `workers/<id>-app-worker/`, keyed by path relative to the repo root.
 *
 * No Playwright suite: an empty one costs a CI browser run that proves nothing.
 */
export function renderSpaWorker(
  spec: ProductSpec,
  options: RenderOptions = {}
): Map<string, string> {
  const dir = `workers/${spec.workerDir}`;
  return new Map<string, string>([
    [`${dir}/.gitignore`, renderGitignore()],
    [`${dir}/README.md`, renderReadme(spec)],
    [`${dir}/e2e/screenshot.mjs`, renderScreenshot(spec)],
    [`${dir}/index.html`, renderIndexHtml(spec)],
    [`${dir}/package.json`, renderPackageJson(spec, options)],
    [`${dir}/src/App.tsx`, renderApp(spec)],
    [`${dir}/src/components/LoginForm.tsx`, renderLoginForm(spec)],
    [`${dir}/src/index.css`, renderIndexCss()],
    [`${dir}/src/lib/auth-client.ts`, renderAuthClient(spec)],
    [`${dir}/src/lib/theme.ts`, renderThemeLib(spec)],
    [`${dir}/src/lib/zod-jitless.ts`, renderZodJitless()],
    [`${dir}/src/main.tsx`, renderMain(spec)],
    [`${dir}/public/theme-boot.js`, renderThemeBoot(spec)],
    [`${dir}/test/App.test.tsx`, renderAppTest(spec)],
    [`${dir}/test/env.d.ts`, renderTestEnv()],
    [`${dir}/test/LoginForm.test.tsx`, renderLoginFormTest(spec)],
    [`${dir}/test/proxy.test.ts`, renderProxyTest(spec)],
    [`${dir}/test/setup-react.ts`, renderSetupReact()],
    [`${dir}/test/theme-boot.test.ts`, renderThemeBootTest(spec)],
    [`${dir}/tsconfig.build.json`, renderTsconfigBuild(spec)],
    [`${dir}/tsconfig.json`, renderTsconfig(spec)],
    [`${dir}/vite.config.ts`, renderViteConfig(spec)],
    [`${dir}/vitest.config.react.ts`, renderReactVitestConfig()],
    [`${dir}/vitest.config.ts`, renderWorkerVitestConfig(spec)],
    [`${dir}/worker/index.ts`, renderWorkerIndex(spec)],
    [`${dir}/wrangler.toml`, renderWranglerToml(spec)],
  ]);
}

export function renderProduct(spec: ProductSpec, options: RenderOptions = {}): Map<string, string> {
  return new Map<string, string>([
    [`packages/product-manifest/src/products/${spec.id}.ts`, renderProductManifest(spec)],
    ...renderSpaWorker(spec, options),
  ]);
}

export type ScaffoldAction =
  /** Matches disk. */
  | 'present'
  /** Written. */
  | 'created'
  /** Dry run only. */
  | 'would-create'
  /** Missing under `--check`. */
  | 'missing'
  /** Differs from disk; skipped unless `--force`. */
  | 'drift';

export interface ScaffoldPlanEntry {
  path: string;
  action: ScaffoldAction;
}

export type ScaffoldMode = 'write' | 'dry-run' | 'check';

/** Diffs the rendered tree against disk; `drift` is not an error in write mode. */
export function scaffoldPlan(
  rendered: ReadonlyMap<string, string>,
  onDisk: ReadonlyMap<string, string | null>,
  mode: ScaffoldMode = 'write'
): ScaffoldPlanEntry[] {
  const absent: Record<ScaffoldMode, ScaffoldAction> = {
    write: 'created',
    'dry-run': 'would-create',
    check: 'missing',
  };

  return [...rendered.entries()].map(([path, contents]) => {
    const existing = onDisk.get(path) ?? null;
    if (existing === null) return { path, action: absent[mode] };
    return { path, action: existing === contents ? 'present' : 'drift' };
  });
}

export function planFailures(entries: readonly ScaffoldPlanEntry[]): ScaffoldPlanEntry[] {
  return entries.filter((e) => e.action === 'missing' || e.action === 'drift');
}
