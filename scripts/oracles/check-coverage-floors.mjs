#!/usr/bin/env node
/**
 * Oracle: no coverage floor moves without the ledger moving with it. Each config's floors are
 * compared with its row in `config/coverage-floors.json`, so a lowered floor is a visible edit to a
 * protected file. A raised floor fails too: a later change could otherwise lower it back and pass.
 * Thresholds are read as text with comments stripped; a config with no one literal is reported.
 * The scope a floor is measured over — coverage `include` and `exclude`, the suite's `test.exclude`
 * and whether a spawned child counts — moves the number without touching a threshold, so it is
 * ledgered beside them: 88% of all but the hard file is a different promise from 88% of everything.
 * CI runs package.json scripts as written, so none sets coverage, and a coverage task runs bare.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import { codeOnlyFor } from '../lib/code-only.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEDGER = 'config/coverage-floors.json';
export const METRICS = ['statements', 'branches', 'functions', 'lines'];
const COVERAGE_TASKS = ['test:coverage', 'test:react:coverage'];

/** `undefined` when the config names `thresholds` in a form this cannot read. */
export function thresholdsOf(text, file) {
  const code = codeOnlyFor(text, file);
  if (!/\bthresholds\b/.test(code)) return null;
  const blocks = [...code.matchAll(/\bthresholds\s*:\s*\{([^{}]*)\}/g)];
  if (blocks.length !== 1) return undefined;
  const pairs = [...blocks[0][1].matchAll(/(\w+)\s*:\s*([^,\s}]+)/g)];
  const floors = {};
  for (const [, metric, value] of pairs) {
    if (!METRICS.includes(metric) || !/^\d+(\.\d+)?$/.test(value)) return undefined;
    floors[metric] = Number(value);
  }
  return floors;
}

/** The `{ … }` that follows `<key>:`, by brace depth, since these blocks nest. */
function blockAfter(code, key, from = 0) {
  const at = code.indexOf(`${key}:`, from);
  if (at === -1) return null;
  const open = code.indexOf('{', at);
  if (open === -1) return null;
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    if (code[i] === '{') depth += 1;
    else if (code[i] === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(open + 1, i);
    }
  }
  return null;
}

/**
 * The elements of the `[ … ]` after `<key>:`, or `undefined` when absent. A non-literal is
 * recorded by its source token, so a scope that moves behind a name still reads as a change.
 */
function arrayAfter(code, key) {
  if (code === null) return undefined;
  const match = new RegExp(`\\b${key}\\s*:\\s*\\[([^\\]]*)\\]`).exec(code);
  if (match === null) return undefined;
  return match[1]
    .split(',')
    .map((element) => element.trim())
    .filter(Boolean)
    .map((element) => {
      const literal = /^(['"`])(.*)\1$/.exec(element);
      return literal === null ? element : literal[2];
    })
    .sort();
}

/** The value after `<key>:`, read as `arrayAfter` reads an element, or a boolean literal's. */
function scalarAfter(code, key) {
  if (code === null) return undefined;
  const value = String.raw`\s*:\s*(?:(['"\x60])(.*?)\1|([^,}\s][^,}\n]*))`;
  const match = new RegExp(String.raw`\b${key}${value}`).exec(code);
  if (match === null) return undefined;
  if (match[1] !== undefined) return match[2];
  const token = match[3].trim();
  return token === 'true' || token === 'false' ? token === 'true' : token;
}

const CHILD_COVERAGE = ['customProviderModule', 'autoAttachSubprocess'];

/** What a vitest config measures coverage over, or `null` when it declares none of its own. */
export function scopeOf(text, file) {
  const code = codeOnlyFor(text, file);
  const test = blockAfter(code, 'test');
  const coverage = blockAfter(code, 'coverage');
  // `coverage` nests inside `test`, so its `exclude` is not the one the suite skips files by.
  const suite = test === null || coverage === null ? test : test.replace(coverage, '');
  const children = CHILD_COVERAGE.map((key) => [key, scalarAfter(coverage, key)]);
  const measuresChildren = children.some(([, value]) => value !== undefined);
  const scope = {
    include: arrayAfter(coverage, 'include'),
    exclude: arrayAfter(coverage, 'exclude'),
    testExclude: arrayAfter(suite, 'exclude'),
    // Part of the scope only beside a child setting: stock `v8` misattributes what a child runs.
    provider: measuresChildren ? scalarAfter(coverage, 'provider') : undefined,
    ...Object.fromEntries(children),
  };
  const declared = Object.fromEntries(Object.entries(scope).filter(([, v]) => v !== undefined));
  return Object.keys(declared).length === 0 ? null : declared;
}

/** A vitest config's whole row: the thresholds, and the scope they are measured over. */
export function floorsOf(text, file) {
  const floors = thresholdsOf(text, file);
  if (floors === null || floors === undefined) return floors;
  const scope = scopeOf(text, file);
  return scope === null ? floors : { ...floors, scope };
}

const show = (floors) => (floors === null ? 'none' : JSON.stringify(floors));
const sameList = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// `--coverage` in any form vitest reads: alone, `--coverage.<key>`, `--coverage=` or negated.
const COVERAGE_FLAG = /^['"]?--(?:no-)?coverage(?:$|[.=])/;
const VITEST = /(?:^|\/)vitest$/;

/** The ledgered config a run in `dir` reads: `config` resolved there, else vitest's default. */
function ledgeredConfig(ledger, dir, config) {
  if (config !== undefined) {
    const file = posix.join(dir, config);
    const own = posix.dirname(file) === dir && /vitest\.config\./.test(posix.basename(file));
    return own && Object.hasOwn(ledger, file) ? file : null;
  }
  const own = (file) =>
    posix.dirname(file) === dir && /^vitest\.config\.[cm]?[jt]s$/.test(posix.basename(file));
  return Object.keys(ledger).find(own) ?? null;
}

/** What makes one leg of a script more than a bare coverage run, or `null` when nothing does. */
function legFaults(ledger, dir, task, leg) {
  const tokens = leg.trim().split(/\s+/).filter(Boolean);
  const flags = tokens.filter((token) => COVERAGE_FLAG.test(token));
  const at = tokens.findIndex((token) => VITEST.test(token));
  if (flags.length === 0 && (at === -1 || !COVERAGE_TASKS.includes(task))) return null;
  if (at === -1) return { faults: [`\`${flags.join(' ')}\``], config: ledgeredConfig(ledger, dir) };
  const args = tokens.slice(at + 1);
  const faults = [];
  // A path names some other `vitest`, which could be any program.
  const extra = tokens.slice(0, tokens[at] === 'vitest' ? at : at + 1);
  let next = 0;
  if (args[0] === 'run') next = 1;
  else faults.push('no `run`');
  let config;
  if (args[next] === '--config' && args[next + 1] && !args[next + 1].startsWith('-')) {
    config = args[next + 1];
    next += 2;
  }
  const rest = args.slice(next);
  const coverage = rest.indexOf('--coverage');
  if (coverage === -1) faults.push('no `--coverage`');
  extra.push(...rest.filter((_, i) => i !== coverage));
  if (extra.length > 0) faults.unshift(`\`${extra.join(' ')}\``);
  const ledgered = ledgeredConfig(ledger, dir, config);
  if (ledgered === null) {
    faults.push(
      config === undefined
        ? `no \`vitest.config.*\` with a row in ${dir}`
        : `\`--config ${config}\`, not a config with a row in ${dir}`
    );
  }
  if (faults.length === 0) return null;
  return { faults, config: ledgered ?? ledgeredConfig(ledger, dir) };
}

/** Why a `&&` leg of a coverage task in a directory with a row is not a bare run, or `null`. */
function chainedLegProblem(ledger, file, name, leg) {
  const dir = posix.dirname(file);
  const text = leg.trim();
  const shown = `${file} \`${name}\` runs \`${text.replaceAll('\n', '\\n')}\``;
  const rule =
    `In a directory with a row in ${LEDGER}, a coverage task is a \`&&\` chain of ` +
    '`vitest run [--config <ledgered config>] --coverage`, so it exits as its suites do.';
  const join = /\|\||[;|&\n]/.exec(text)?.[0];
  if (join !== undefined) {
    const op = join === '\n' ? 'newline' : `\`${join}\``;
    return `${shown}, whose ${op} can exit 0 when the suite fails. ${rule}`;
  }
  const runs = text.split(/\s+/).some((token) => VITEST.test(token) || COVERAGE_FLAG.test(token));
  if (!runs) return `${shown}, which is not a coverage run of ${dir}. ${rule}`;
  return settingProblem(ledger, file, name, leg);
}

/** The problem with a leg that sets coverage on the command line, or `null` when it is bare. */
function settingProblem(ledger, file, name, leg) {
  const dir = posix.dirname(file);
  const found = legFaults(ledger, dir, name, leg);
  if (found === null) return null;
  return (
    `${file} \`${name}\` runs \`${leg.trim()}\`, with ${found.faults.join(', ')}. Set it ` +
    `in ${found.config ?? `a vitest config in ${dir}`} instead, where ${LEDGER} holds it; ` +
    'a coverage run is `vitest run [--config <ledgered config>] --coverage`.'
  );
}

/**
 * A problem per leg of a package.json script (`scripts`, by path) that sets coverage, or of a
 * coverage task, in a directory with a row as the root is not, that is not a bare run.
 */
function commandLineProblems(ledger, scripts) {
  const problems = [];
  const rowed = new Set(Object.keys(ledger).map((row) => posix.dirname(row)));
  for (const [file, byName] of Object.entries(scripts)) {
    for (const [name, body] of Object.entries(byName)) {
      if (typeof body !== 'string') continue;
      const chained = COVERAGE_TASKS.includes(name) && rowed.has(posix.dirname(file));
      const legs = chained ? body.split('&&') : body.split(/&&|\|\||[;|\n]/);
      for (const leg of legs) {
        const problem = chained
          ? chainedLegProblem(ledger, file, name, leg)
          : settingProblem(ledger, file, name, leg);
        if (problem !== null) problems.push(problem);
      }
    }
  }
  return problems;
}

/** Every way the tree's floors differ from `ledger`: a config's, and a package.json script's. */
export function floorProblems(ledger, configs, scripts = {}) {
  const problems = commandLineProblems(ledger, scripts);
  for (const [file, floors] of Object.entries(configs)) {
    if (floors === undefined) {
      problems.push(
        `${file}: its \`thresholds\` is not one literal object of numbers, so it cannot be ` +
          `held to ${LEDGER}. Write it as \`thresholds: { statements: 90, … }\`.`
      );
      continue;
    }
    if (!(file in ledger)) {
      problems.push(`${file} has no row in ${LEDGER}: add "${file}": ${show(floors)}.`);
      continue;
    }
    const row = ledger[file];
    if (!sameList(row?.scope, floors?.scope)) {
      problems.push(
        `${file} measures coverage over ${show(floors?.scope ?? null)}, and its row in ${LEDGER} ` +
          `records ${show(row?.scope ?? null)}. The scope is half the floor — excluding a file, ` +
          'or the children a test spawns, moves the number as surely as lowering it does — so ' +
          'make the same edit to the row, in its own reviewed change.'
      );
    }
    if (!sameList(row?.exclude, floors?.exclude)) {
      problems.push(
        `${file} excludes ${show(floors?.exclude ?? [])} from coverage, and its row in ${LEDGER} ` +
          `excludes ${show(row?.exclude ?? [])}. An exclusion is a floor: make the same edit to ` +
          'the row, in its own reviewed change.'
      );
    }
    const metrics = new Set([...Object.keys(row ?? {}), ...Object.keys(floors ?? {})]);
    metrics.delete('exclude');
    metrics.delete('scope');
    for (const metric of metrics) {
      const want = row?.[metric];
      const has = floors?.[metric];
      if (want === has) continue;
      if (want !== undefined && (has === undefined || has < want)) {
        problems.push(
          `${file} lowers ${metric} to ${has ?? 'nothing'}, below its floor of ${want} in ` +
            `${LEDGER}. Raise the coverage instead; a lowered floor is the ledger's edit to make, ` +
            'in its own reviewed change.'
        );
      } else {
        problems.push(
          `${file} raises ${metric} to ${has}, above its row's ${want ?? 'nothing'}: raise the row ` +
            `in ${LEDGER} to match, so the new floor holds.`
        );
      }
    }
  }
  for (const file of Object.keys(ledger)) {
    if (!(file in configs)) {
      problems.push(`${LEDGER} has a row for ${file}, which is not a tracked vitest config.`);
    }
  }
  return problems;
}

const tracked = (root, spec) =>
  execFileSync('git', ['ls-files', spec], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
const read = (root, file) => readFileSync(join(root, file), 'utf8');

export function readConfigs(root = ROOT) {
  return Object.fromEntries(
    tracked(root, '*vitest.config.*').map((file) => [file, floorsOf(read(root, file), file)])
  );
}

/** Each tracked package.json's `scripts`, by path. */
export function readScripts(root = ROOT) {
  return Object.fromEntries(
    tracked(root, '*package.json')
      .filter((file) => /(?:^|\/)package\.json$/.test(file) && !file.includes('node_modules/'))
      .map((file) => [file, JSON.parse(read(root, file)).scripts ?? {}])
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ledger = JSON.parse(readFileSync(join(ROOT, LEDGER), 'utf8')).floors;
  const configs = readConfigs();
  const scripts = readScripts();
  const problems = floorProblems(ledger, configs, scripts);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`::error file=${LEDGER}::${problem}`);
    console.error(`\n❌ ${problems.length} coverage floor problem(s).`);
    process.exit(1);
  }
  const set = Object.values(configs).filter((floors) => floors !== null).length;
  console.log(
    `✅ coverage-floors:check — ${Object.keys(configs).length} vitest configs, ` +
      `${set} with floors, every one at its row in ${LEDGER}; ${Object.keys(scripts).length} ` +
      'package.json files set no coverage on the command line and run each coverage task bare.'
  );
}
