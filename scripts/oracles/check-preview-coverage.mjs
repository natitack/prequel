#!/usr/bin/env node
/**
 * Every component `@workers/react-ui` exports has a preview; every preview names a real export.
 */

/**
 * The expected set is every PascalCase value export of `BARRELS`, derived rather than listed.
 * Type-only exports are excluded: `export type { ... }` cannot render. `--json` reports `expected`.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const PREVIEW_DIR = 'lab/ui/previews';

const PACKAGE_JSON = 'packages/react-ui/package.json';

const NOT_RENDERED = {
  './test-setup': 'vitest helpers, all camelCase: no components to render',
  './press': 'the gesture arithmetic: camelCase and ALL-CAPS only',
  './styles/tokens.css': 'a stylesheet, with no export clause to parse',
  './styles/app.css': 'a stylesheet, with no export clause to parse',
};

/**
 /**
  * Entry points a consumer renders from. `unaccountedEntries` fails any unlisted `exports` entry.
  */
const BARRELS = [
  'packages/react-ui/src/index.ts',
  'packages/react-ui/src/settings/index.ts',
  'packages/react-ui/src/files/index.ts',
  'packages/react-ui/src/theme/index.ts',
];

const json = process.argv.includes('--json');

const git = (...args) =>
  execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

/** Every name exported as a value (not `export type`) from one barrel file. */
function valueExports(relPath) {
  const source = readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
  const names = new Set();

  // `export { A, B as C }`, but not `export type` nor a `type X` specifier.
  for (const match of source.matchAll(/export\s+(type\s+)?\{([^}]*)\}/g)) {
    if (match[1]) continue;
    for (const specifier of match[2].split(',')) {
      const trimmed = specifier.trim();
      if (!trimmed || /^type\s/.test(trimmed)) continue;
      const name = trimmed
        .split(/\s+as\s+/)
        .pop()
        .trim();
      if (name) names.add(name);
    }
  }

  for (const match of source.matchAll(
    /export\s+(?:declare\s+)?(?:function|const|class)\s+([A-Za-z0-9_]+)/g
  )) {
    names.add(match[1]);
  }

  return names;
}

/** PascalCase, and not an all-caps constant such as `THEME_PRESETS`. */
const isComponentName = (name) => /^[A-Z][A-Za-z0-9]*$/.test(name) && !/^[A-Z0-9_]+$/.test(name);

function unaccountedEntries() {
  const map = JSON.parse(readFileSync(path.join(REPO_ROOT, PACKAGE_JSON), 'utf8')).exports ?? {};
  const barrels = new Set(BARRELS.map((b) => `./${path.relative('packages/react-ui', b)}`));
  return Object.entries(map).flatMap(([subpath, target]) => {
    if (subpath in NOT_RENDERED) return [];
    // `exports` targets are package-relative; `BARRELS` are repo-relative. Compare in one frame.
    const normalized = typeof target === 'string' ? target.replace(/^\.\//, './') : null;
    if (normalized === null) return [{ subpath, target: String(target) }];
    return barrels.has(normalized) ? [] : [{ subpath, target: normalized }];
  });
}

const problems = [];

const trackedBarrels = new Set(
  git('ls-files', '-z', ...BARRELS)
    .split('\0')
    .filter(Boolean)
);
for (const barrel of BARRELS) {
  if (!trackedBarrels.has(barrel)) {
    problems.push({
      kind: 'missing-barrel',
      name: barrel,
      detail: `${barrel} is not a tracked file. If an entry point moved, update BARRELS in ${path.relative(REPO_ROOT, import.meta.filename)}.`,
    });
  }
}

for (const { subpath, target } of unaccountedEntries()) {
  problems.push({
    kind: 'unaccounted-entry',
    name: subpath,
    detail: `${PACKAGE_JSON} exports ${subpath} (${target}), which is neither in BARRELS nor in NOT_RENDERED. Its components are unchecked while this reports full coverage. Add it to BARRELS, or to NOT_RENDERED with the reason it renders nothing.`,
  });
}

if (problems.length === 0) {
  const exported = new Set();
  for (const barrel of BARRELS) for (const name of valueExports(barrel)) exported.add(name);

  const expected = [...exported].filter(isComponentName).sort();

  const previews = new Set(
    readdirSync(path.join(REPO_ROOT, PREVIEW_DIR))
      .filter((file) => file.endsWith('.tsx') && !file.startsWith('_'))
      .map((file) => file.replace(/\.tsx$/, ''))
  );

  for (const name of expected) {
    if (!previews.has(name)) {
      problems.push({
        kind: 'no-preview',
        name,
        detail: `${name} is exported by @workers/react-ui but has no ${PREVIEW_DIR}/${name}.tsx. Nobody can look at it. Add one story per meaningful state; the JSDoc above each export becomes its caption.`,
      });
    }
  }

  for (const name of [...previews].sort()) {
    if (!exported.has(name)) {
      problems.push({
        kind: 'orphan-preview',
        name,
        detail: `${PREVIEW_DIR}/${name}.tsx has no matching value export from @workers/react-ui. It was renamed or removed — delete the preview, or rename it to match.`,
      });
    }
  }

  if (json) {
    console.log(
      JSON.stringify({ expected: expected.length, previews: previews.size, problems }, null, 2)
    );
    process.exit(problems.length ? 1 : 0);
  }

  if (problems.length === 0) {
    console.log(
      `✓ pnpm run preview-coverage:check — ${previews.size} previews cover all ${expected.length} exported components`
    );
    process.exit(0);
  }
}

if (json) {
  console.log(JSON.stringify({ problems }, null, 2));
} else {
  console.error(`✗ pnpm run preview-coverage:check — ${problems.length} problem(s)\n`);
  for (const problem of problems) {
    console.error(`  ✗ [${problem.kind}] ${problem.name}`);
    console.error(`        ${problem.detail}\n`);
  }
  console.error(`The lab:  ${PREVIEW_DIR}/  —  see lab/ui/README.md`);
}
process.exit(1);
