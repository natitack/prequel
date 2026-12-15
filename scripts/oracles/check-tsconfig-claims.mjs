#!/usr/bin/env node
/**
 * Three tsconfig claims that fail silently: C (each file is claimed by its workspace's config),
 * B (a cached build keeps tsc's incremental state inside `dist/**`),
 * T (`typecheck` compiles the claim).
 * Offline and cheap, so it is a hard gate: a `realpathSync` per file would cost 24-35s.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, join, basename } from 'node:path';
import ts from 'typescript';

const LEDGER_FILE = 'config/tsconfig-oracle.json';
const ESLINT_CONFIG = 'eslint.config.js';
// `lab/*` is in scope: an unclaimed file falls through to the root config, which claims nothing
// and would turn it into a silent downgrade.
const SCOPES = ['packages/*', 'workers/*', 'lab/*'];

/** TS18002 and TS18003 mean a config claims nothing legitimately; other diagnostics are faults. */
const EMPTY_CLAIM_DIAGNOSTICS = new Set([18002, 18003]);

const verbose = process.argv.includes('--verbose');

function fail(message) {
  console.error(message);
  process.exit(2);
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

const ROOT = git('rev-parse', '--show-toplevel').trim();
if (!ROOT) fail('Not inside a git repository.');

const files = git('ls-files', '-z', ...SCOPES)
  .split('\0')
  .filter((f) => /\.tsx?$/.test(f));

/** The configs an ancestor walk lands on: `tsconfig.json` only, never `tsconfig.build.json`. */
const configs = git('ls-files', '-z', '*tsconfig.json')
  .split('\0')
  .filter((c) => c && basename(c) === 'tsconfig.json');

const claims = new Map();
const perConfigCount = [];

for (const rel of configs) {
  const abs = resolve(ROOT, rel);
  const { config, error } = ts.readConfigFile(abs, ts.sys.readFile);
  if (error) {
    fail(`Could not read ${rel}: ${ts.flattenDiagnosticMessageText(error.messageText, ' ')}`);
  }
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, dirname(abs), undefined, abs);
  const real = (parsed.errors ?? []).filter((d) => !EMPTY_CLAIM_DIAGNOSTICS.has(d.code));
  if (real.length > 0) {
    const detail = real
      .map((d) => `  TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`)
      .join('\n');
    fail(`${rel} did not expand cleanly:\n${detail}`);
  }
  claims.set(rel, new Set(parsed.fileNames.map((f) => resolve(f))));
  perConfigCount.push([rel, parsed.fileNames.length]);
}

/** The root config claims nothing: an `include` there would restore the silent fall-through. */
const rootClaims = claims.get('tsconfig.json')?.size ?? 0;
if (rootClaims > 0) {
  console.error(`❌ The repo-root tsconfig.json claims ${rootClaims} file(s); it must claim none.`);
  console.error('   An `include` at the root re-creates the silent fall-through step 8a removed:');
  console.error(
    '   a file missing from its own workspace config resolves here instead of erroring.'
  );
  console.error('   Fix: restore `"files": []` and `"include": []` in the root tsconfig.json.\n');
  console.error('Found 1 problem(s) with tsconfig.json claims.');
  process.exit(1);
}

/**
 * Walks up as pure strings. tsserver and typescript-eslint keep walking when a file is outside the
 * nearest config's `include`, so a narrowed config silently hands files to the wrong `lib`.
 */
function walk(relFile) {
  const abs = resolve(ROOT, relFile);
  const chain = [];
  let dir = dirname(relFile);
  for (;;) {
    const candidate = dir === '.' ? 'tsconfig.json' : `${dir}/tsconfig.json`;
    if (claims.has(candidate)) {
      chain.push(candidate);
      if (claims.get(candidate).has(abs)) return { owner: candidate, chain };
    }
    if (dir === '.' || dir === '') return { owner: null, chain };
    dir = dirname(dir);
  }
}

const workspaceOf = (p) => p.split('/').slice(0, 2).join('/');

const unclaimed = [];
const foreign = [];
for (const file of files) {
  const { owner, chain } = walk(file);
  if (owner === null) unclaimed.push({ file, chain });
  else if (workspaceOf(owner) !== workspaceOf(file)) foreign.push({ file, owner, chain });
}

// The ledger stands in for ESLint's type-aware file set, which would cost about 50x this check.
// Every entry re-proves its `eslintIgnore` string in `eslint.config.js`.
if (!existsSync(join(ROOT, LEDGER_FILE))) fail(`Missing ${LEDGER_FILE}.`);
const ledger = JSON.parse(readFileSync(join(ROOT, LEDGER_FILE), 'utf8'));
const eslintConfigText = readFileSync(join(ROOT, ESLINT_CONFIG), 'utf8');

function globToRe(glob) {
  let rx = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*' && glob[i + 2] === '/') {
        rx += '(?:.*/)?';
        i += 2;
      } else if (glob[i + 1] === '*') {
        rx += '.*';
        i += 1;
      } else {
        rx += '[^/]*';
      }
    } else if ('.+^${}()|[]\\?'.includes(c)) {
      rx += `\\${c}`;
    } else {
      rx += c;
    }
  }
  return new RegExp(`^${rx}$`);
}

const unclaimedSet = new Set(unclaimed.map((u) => u.file));
const allowed = new Set();
let failures = 0;

for (const entry of ledger.unclaimed ?? []) {
  const re = globToRe(entry.glob);
  const matched = files.filter((f) => re.test(f));

  if (matched.length === 0) {
    failures++;
    console.error(`❌ ${LEDGER_FILE}: exception \`${entry.glob}\` matches no tracked file.`);
    console.error('   It is dead and must be deleted.\n');
    continue;
  }

  const nowClaimed = matched.filter((f) => !unclaimedSet.has(f));
  if (nowClaimed.length > 0) {
    failures++;
    console.error(`❌ ${LEDGER_FILE}: exception \`${entry.glob}\` is stale.`);
    console.error('   These files are now claimed by their own workspace, so the exception is no');
    console.error('   longer needed and must be deleted:');
    for (const f of nowClaimed.slice(0, 10)) console.error(`     ${f}`);
    console.error('');
    continue;
  }

  if (!eslintConfigText.includes(entry.eslintIgnore)) {
    failures++;
    console.error(`❌ ${LEDGER_FILE}: exception \`${entry.glob}\` no longer justifies itself.`);
    console.error(
      `   Its eslintIgnore string ${JSON.stringify(entry.eslintIgnore)} does not appear`
    );
    console.error(
      `   in ${ESLINT_CONFIG}. A file may be left unclaimed ONLY because no type-aware`
    );
    console.error(
      '   lint block claims it. If that ignore is gone, the file is type-aware now and'
    );
    console.error('   must be claimed by its workspace tsconfig.json instead.\n');
    continue;
  }

  for (const f of matched) allowed.add(f);
}

for (const { file, owner, chain } of foreign) {
  failures++;
  console.error(`❌ ${file} is claimed by ${owner}, outside its own workspace.`);
  console.error(`   walk: ${chain.join(' -> ')}`);
  console.error('   Post-8a the only config that can do this is the repo root, so this means the');
  console.error('   root tsconfig.json got un-emptied.\n');
}

for (const { file, chain } of unclaimed) {
  if (allowed.has(file)) continue;
  failures++;
  console.error(`❌ ${file} is claimed by no tsconfig.json.`);
  console.error(
    `   walk: ${chain.length ? chain.join(' -> ') : '(no tsconfig.json on any ancestor)'}`
  );
  console.error(
    '   tsserver and typescript-eslint would walk past every one of those and type-check'
  );
  console.error('   this file against the wrong config, silently.');
  console.error(
    `   Fix: widen \`include\` in ${workspaceOf(file)}/tsconfig.json — or, if the file is`
  );
  console.error(`   deliberately outside type-aware lint, add an entry to ${LEDGER_FILE} AND the`);
  console.error(`   matching \`ignores:\` string to ${ESLINT_CONFIG}.\n`);
}

// B-family: `turbo run build` caches `dist/**`, so tsc's `tsBuildInfoFile` must live inside it.
// Outside it, a stale buildinfo can make a restored build emit nothing, and turbo caches that.
// Only emitting configs count: a `noEmit` config has no `dist` step to protect.
const turboOutputs = (() => {
  try {
    const turbo = JSON.parse(readFileSync(join(ROOT, 'turbo.json'), 'utf8'));
    return (turbo.tasks ?? turbo.pipeline ?? {}).build?.outputs ?? [];
  } catch {
    return null;
  }
})();

if (turboOutputs === null) {
  failures++;
  console.error('❌ turbo.json is unreadable, so the build-cache claim cannot be checked.');
} else if (!turboOutputs.some((o) => String(o).startsWith('dist'))) {
  // No cached emit is left: the family is moot, and the run says so rather than passing silently.
  console.log('ℹ️  turbo `build` does not cache `dist/**`; the buildinfo rule does not apply.');
} else {
  let emitting = 0;
  const workspaces = [
    ...new Set(
      git('ls-files', '-z', ...SCOPES.map((g) => `${g}/package.json`))
        .split('\0')
        .filter(Boolean)
        .map((f) => dirname(f))
    ),
  ].sort();
  for (const ws of workspaces) {
    let pkg;
    try {
      pkg = JSON.parse(readFileSync(join(ROOT, ws, 'package.json'), 'utf8'));
    } catch {
      continue;
    }
    const named = /-p\s+(\S+)/.exec(String(pkg.scripts?.build ?? ''));
    if (named === null) continue;
    const cfgRel = `${ws}/${named[1]}`;
    if (!existsSync(join(ROOT, cfgRel))) continue;
    const parsed = ts.readConfigFile(join(ROOT, cfgRel), ts.sys.readFile);
    if (parsed.error !== undefined) continue;
    // An inherited `outDir` is invisible here, since `readConfigFile` does not resolve `extends`.
    const co = parsed.config?.compilerOptions ?? {};
    if (co.outDir === undefined || co.noEmit === true) continue;

    // Reads the emitted output rather than assuming `dist`: another output dir is not `dist/**`.
    const outDir = String(co.outDir).replace(/^\.\//, '').replace(/\/+$/, '');
    const cached = turboOutputs.some((o) => String(o).replace(/\/\*+$/, '') === outDir);
    if (!cached) continue;

    emitting++;
    const bi = co.tsBuildInfoFile;
    if (typeof bi !== 'string' || bi.includes(`${outDir}/`)) continue;
    failures++;
    console.error(`❌ ${cfgRel} emits into \`${outDir}/\` but keeps its buildinfo at ${bi}.`);
    console.error('   turbo caches `dist/**` and not that path, so the two fall out of step: a');
    console.error('   restored `dist` plus a newer buildinfo makes tsc emit nothing, and turbo');
    console.error('   then caches the stale output under the correct input hash — for every');
    console.error('   worktree sharing ~/.turbo, on a cache hit.');
    console.error(
      `   Fix: \`"tsBuildInfoFile": "./${outDir}/.tsbuildinfo"\`, so it travels with what`
    );
    console.error(
      "   it describes. Do NOT do this to a `noEmit` config — see this file's header.\n"
    );
  }
  if (emitting === 0) {
    // Guards a vacuous pass: no emitting package found means nothing was checked.
    failures++;
    console.error('❌ no package whose `build` script names an emitting tsconfig was found.');
    console.error('   The buildinfo rule matched nothing, which is not the same as passing.');
  }
}

// T-family: `typecheck` must compile the file set the C-family claims, not a narrow build config.
// A `tsconfig.build.json` covering `src` only left the test files uncompiled, so errors crept back.
{
  let typechecked = 0;
  const tsWorkspaces = [
    ...new Set(
      git('ls-files', '-z', ...SCOPES.map((g) => `${g}/package.json`))
        .split('\0')
        .filter(Boolean)
        .map((f) => dirname(f))
    ),
  ].sort();
  for (const ws of tsWorkspaces) {
    let pkg;
    try {
      pkg = JSON.parse(readFileSync(join(ROOT, ws, 'package.json'), 'utf8'));
    } catch {
      continue;
    }
    const script = String(pkg.scripts?.typecheck ?? '');
    if (!/^tsc(\s|$)/.test(script)) continue;
    typechecked++;
    const named = /(?:-p|--project)\s+(\S+)/.exec(script)?.[1] ?? 'tsconfig.json';
    if (basename(named) === 'tsconfig.json') continue;
    failures++;
    console.error(`❌ ${ws}'s \`typecheck\` compiles ${named}, not its tsconfig.json.`);
    console.error('   tsconfig.json is the set every file here is claimed by (tests included),');
    console.error('   and nothing else compiles it: type-aware ESLint does not report TS errors.');
    console.error('   Fix: `"typecheck": "tsc -p tsconfig.json --noEmit"`. `build` keeps');
    console.error(`   ${named}, so what ships does not change.\n`);
  }
  if (typechecked === 0) {
    failures++;
    console.error('❌ no workspace has a `typecheck` script that runs tsc.');
    console.error('   The typecheck rule matched nothing, which is not the same as passing.');
  }
}

if (failures > 0) {
  console.error(`Found ${failures} problem(s) with tsconfig.json claims.`);
  process.exit(1);
}

if (verbose) {
  console.log('Files claimed per config:');
  for (const [rel, n] of perConfigCount.slice().sort((a, b) => b[1] - a[1])) {
    if (n > 0) console.log(`  ${String(n).padStart(4)}  ${rel}`);
  }
  console.log('');
}

console.log(
  `✅ ${files.length} tracked .ts/.tsx claimed by their own workspace tsconfig.json ` +
    `(${configs.length} configs, ${allowed.size} allow-listed, ${foreign.length} foreign)`
);
