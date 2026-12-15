#!/usr/bin/env node
/**
 * The design-language adherence oracle: UI source uses the design language's own vocabulary.
 * T1-T4 mechanise `packages/react-ui/docs/DESIGN-LANGUAGE.md`. Not an ESLint rule: ESLint is
 * not in the push gate, and no rule can say "banned, and tokens.css names the replacement".
 */

// Every expected set is derived from tokens.css; only `TAILWIND_NON_COLOUR` is hand-written.

// A scope is added once its workspace sweeps clean; `trackedFiles()` checks each matches.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ALL_CHECKS = ['T1', 'T2', 'T3', 'T4'];

/** Directories scanned. Widen only after sweeping the workspace clean. */
const SCOPES = [
  'workers/notes-app-worker/src',
  'packages/product-manifest/src/scaffold',
  'packages/client-runtime/src',
  'packages/react-ui/src',
  // The design lab is in scope: `lab/ui/screens` is where a draft meets the language first.
  'lab/ui/previews',
  'lab/ui/src',
  'lab/ui/screens',
];

const TOKENS_CSS = 'packages/react-ui/src/styles/tokens.css';
const LEDGER = 'config/design-token-oracle.json';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

function parseArgs(argv) {
  const opts = { only: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      continue;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--only') {
      const value = argv[++i];
      if (!value || !ALL_CHECKS.includes(value)) {
        console.error(`--only needs one of: ${ALL_CHECKS.join(', ')}`);
        process.exit(2);
      }
      opts.only = value;
    } else if (arg.startsWith('--only=')) {
      // Rejected, not honoured: `--only=C2` elsewhere runs every check and looks like one.
      console.error('Use `--only T1` with a space, not `--only=T1`.');
      process.exit(2);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return opts;
}

/** The legal radius utilities: `--radius-*` in `@theme`, which Tailwind turns into `rounded-*`. */
function deriveRadiusRoles(css) {
  const roles = [...css.matchAll(/^\s*--radius-([a-z]+):/gm)].map((m) => m[1]);
  if (roles.length === 0) {
    throw new Error(`${TOKENS_CSS} declares no --radius-* tokens; the T1 rule cannot be derived.`);
  }
  return roles;
}

/** The neutral-step to role map. A border role covers `divide-` and `ring-` too. */
function deriveNeutralRoleMap(css) {
  const map = new Map();
  for (const [, role, step] of css.matchAll(
    /^\s*--(surface-[a-z]+|border-[a-z]+):\s*var\(--neutral-(\d+)\)/gm
  )) {
    const prefixes = role.startsWith('surface-') ? ['bg', 'text'] : ['border', 'divide', 'ring'];
    for (const prefix of prefixes) {
      map.set(`${prefix}-neutral-${step}`, `${prefix}-${role}`);
    }
  }
  if (map.size === 0) {
    throw new Error(
      `${TOKENS_CSS} declares no surface/border roles; the T3 rule cannot be derived.`
    );
  }
  return map;
}

/** The text inside every `@theme { … }` block: what Tailwind turns into utilities. */
function themeBlocks(css) {
  return [...css.matchAll(/@theme[^{]*\{([^}]*)\}/g)].map((m) => m[1]).join('\n');
}

/** The `--color-*` names in `@theme`: only those generate colour utilities. */
export function deriveColourNames(css) {
  const names = new Set(
    [...themeBlocks(css).matchAll(/^\s*--color-([a-z0-9-]+):/gm)].map((m) => m[1])
  );
  if (names.size === 0) {
    throw new Error(
      `${TOKENS_CSS} declares no --color-* in @theme; the T4 rule cannot be derived.`
    );
  }
  return names;
}

/** Hand-written classes under a colour prefix, such as `.text-heading`, which is a type ramp. */
export function deriveStylesheetClasses(css) {
  return new Set(
    [...css.matchAll(/(?:^|[\s,>+~])\.([a-z][a-z0-9-]*)(?=[\s,{:.>+~])/gm)]
      .map((m) => m[1])
      .concat([...css.matchAll(/@utility\s+([a-z][a-z0-9-]*)/g)].map((m) => m[1]))
  );
}

/** Colour-taking utilities, longest stem first, so `ring-offset-` is not read as `ring-`. */
const COLOUR_PREFIXES = [
  'ring-offset',
  'decoration',
  'outline',
  'border',
  'divide',
  'stroke',
  'text',
  'fill',
  'ring',
  'from',
  'via',
  'bg',
  'to',
];

/** `border-t-primary-9` and `divide-x-…`: a side sits between stem and colour. */
const SIDES = { border: '[xytrblse]', divide: '[xy]' };

// Tailwind's grammar, not this repo's: a missing word fails as a T4 finding on a working class.
const TAILWIND_NON_COLOUR = {
  text: /^(?:xs|sm|base|lg|xl|left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|shadow(?:-.+)?)$/,
  bg: /^(?:fixed|local|scroll|auto|cover|contain|none|repeat(?:-.+)?|no-repeat|center|top|bottom|left|right|(?:top|bottom)-(?:left|right)|(?:left|right)-(?:top|bottom)|(?:clip|origin|blend|size|position|linear|radial|conic|gradient)(?:-.+)?)$/,
  border: /^(?:solid|dashed|dotted|double|hidden|none|collapse|separate|spacing(?:-.+)?)$/,
  divide: /^(?:solid|dashed|dotted|double|hidden|none|reverse)$/,
  outline: /^(?:none|hidden|solid|dashed|dotted|double|offset(?:-.+)?)$/,
  decoration: /^(?:solid|dashed|dotted|double|wavy|auto|from-font|clone|slice)$/,
  ring: /^inset$/,
  'ring-offset': /^$/,
  fill: /^none$/,
  stroke: /^none$/,
  from: /^$/,
  via: /^none$/,
  to: /^$/,
};

/** Colours Tailwind always has, whatever the theme declares. */
const TAILWIND_COLOUR_KEYWORDS = new Set(['transparent', 'current', 'inherit', 'white', 'black']);

/** `-50`, `-100` … `-900`, `-950`: the steps of Tailwind's default palette. */
const STOCK_PALETTE_STEP = /-(?:50|[1-9]00|950)$/;

// One whole class, with bracketed or named variants; the lookahead keeps CSS and quoted keys out.
const COLOUR_UTILITY = new RegExp(
  '(?:^|[\\s"\'`])' +
    '((?:(?:[\\w@*/-]+(?:\\[[^\\]\\s]*\\])?|\\[[^\\]\\s]*\\]):)*)' +
    `!?(${COLOUR_PREFIXES.join('|')})` +
    '-([a-z][a-z0-9]*(?:-[a-z0-9]+)*)' +
    '(\\/[\\w.%[\\]()-]+)?!?' +
    '(?=$|\\s|["\'`](?!\\s*:))',
  'gm'
);

// Skips stock steps (`red-500`) and names written as data, such as `border-structural`.
export function undeclaredColourUtilities(source, colours, stylesheetClasses = new Set()) {
  const found = [];
  for (const m of source.matchAll(COLOUR_UTILITY)) {
    const [whole, variants, prefix, rawName] = m;
    const cls = `${prefix}-${rawName}`;
    // `ring-offset-2` backtracks to `ring-` plus `offset-2`: a width, not a colour.
    if (COLOUR_PREFIXES.some((p) => p.length > prefix.length && `${cls}-`.startsWith(`${p}-`))) {
      continue;
    }
    let name = rawName;
    const side = SIDES[prefix] && new RegExp(`^${SIDES[prefix]}(?:-(.+))?$`).exec(name);
    if (side) {
      if (!side[1] || !/^[a-z]/.test(side[1])) continue;
      name = side[1];
    }
    if (colours.has(name) || TAILWIND_COLOUR_KEYWORDS.has(name)) continue;
    if (TAILWIND_NON_COLOUR[prefix].test(name)) continue;
    if (stylesheetClasses.has(cls) || colours.has(cls)) continue;
    if (STOCK_PALETTE_STEP.test(name)) continue;
    found.push({
      index: m.index + (/^[\s"'`]/.test(whole) ? 1 : 0),
      variants,
      cls,
      name,
    });
  }
  return found;
}

/** The declared members of the family a name reaches for, such as the `surface-*` roles. */
export function declaredSiblings(name, colours) {
  const family = name.split('-')[0];
  return [...colours].filter((c) => c.startsWith(`${family}-`) && !/-\d+$/.test(c));
}

function trackedFiles() {
  const perScope = SCOPES.map((scope) => [
    scope,
    execFileSync('git', ['ls-files', '-z', scope], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    })
      .split('\0')
      .filter((f) => /\.(ts|tsx)$/.test(f)),
  ]);

  // One `git ls-files` per scope names the entry that matched nothing.
  const empty = perScope.filter(([, files]) => files.length === 0).map(([scope]) => scope);
  if (empty.length > 0) {
    throw new Error(
      `SCOPES entr${empty.length === 1 ? 'y matches' : 'ies match'} no tracked .ts/.tsx file: ` +
        `${empty.join(', ')}. A scope that matches nothing passes every check — ` +
        'fix the path, or remove the entry if the workspace is gone.'
    );
  }

  return perScope.flatMap(([, files]) => files);
}

/** Every tracked stylesheet, concatenated: where a hand-written class can live. */
function trackedStylesheets() {
  return execFileSync('git', ['ls-files', '-z', '--', '*.css'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
    .split('\0')
    .filter((f) => f && fs.existsSync(path.join(REPO_ROOT, f)))
    .map((f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8'))
    .join('\n');
}

/** Blank out comments, keeping offsets so line numbers stay exact; prose names are not uses. */
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (match) => match.replace(/[^\n]/g, ' '));
}

function lineOf(source, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (source[i] === '\n') line++;
  return line;
}

// A bare `rounded` is the seed `--radius`, not a tier: it picks a radius no role maps to.
// `rounded-full` is exempt. A trailing colon marks a JS object key, not markup (cn.ts).
// Quoted keys, and every other radius class, which all contain a hyphen, are unaffected.
const STOCK_RADIUS =
  /\brounded(?:-[trbl]{1,2})?(?:-(none|xs|sm|md|lg|xl|2xl|3xl|4xl)\b|\b(?![-:]))/g;
const ARBITRARY_RADIUS = /\brounded(?:-[trbl]{1,2})?-\[/g;

/** Every finding, unsuppressed: the caller applies the ledger, which needs this complete list. */
export function runChecks({ only }) {
  const css = fs.readFileSync(path.join(REPO_ROOT, TOKENS_CSS), 'utf8');
  const radiusRoles = deriveRadiusRoles(css);
  const neutralRoles = deriveNeutralRoleMap(css);
  const colours = deriveColourNames(css);
  const stylesheetClasses = deriveStylesheetClasses(trackedStylesheets());

  // Bracketed variants (`data-[highlighted]:`) are the resting states of menus and selects.
  const literalNeutral = new RegExp(
    `(?:^|[\\s"'\`])((?:(?:[a-z-]+|[a-z-]+\\[[^\\]]*\\]):)*)(${[...neutralRoles.keys()].join('|')})\\b`,
    'g'
  );

  const findings = [];
  const wanted = only ? [only] : ALL_CHECKS;

  for (const file of trackedFiles()) {
    const abs = path.join(REPO_ROOT, file);
    // `git ls-files` lists a deleted, unstaged file too, and it has nothing to check.
    if (!fs.existsSync(abs)) continue;
    const source = stripComments(fs.readFileSync(abs, 'utf8'));

    if (wanted.includes('T1')) {
      for (const m of source.matchAll(STOCK_RADIUS)) {
        findings.push({
          check: 'T1',
          file,
          line: lineOf(source, m.index),
          snippet: m[0],
          reason:
            (m[1]
              ? `\`${m[0]}\` is a fixed value that ignores the user's radius preference. `
              : `\`${m[0]}\` is the bare seed \`--radius\`, not a tier — it tracks the ` +
                `user's preference but sits below the hierarchy the tiers derive from. `) +
            `Use ${radiusRoles.map((r) => `rounded-${r}`).join(' / ')} — the tier that ` +
            `matches what this element IS (control / surface / window).`,
        });
      }
    }

    if (wanted.includes('T2')) {
      for (const m of source.matchAll(ARBITRARY_RADIUS)) {
        findings.push({
          check: 'T2',
          file,
          line: lineOf(source, m.index),
          snippet: `${m[0]}…]`,
          reason:
            "An arbitrary radius is not in the design-system stylesheet's compiled set, " +
            'so it renders as a square corner there. Use the three-tier hierarchy.',
        });
      }
    }

    if (wanted.includes('T3')) {
      for (const m of source.matchAll(literalNeutral)) {
        const [, variants, cls] = m;
        findings.push({
          check: 'T3',
          file,
          line: lineOf(source, m.index),
          snippet: `${variants}${cls}`,
          reason:
            `\`${cls}\` names a step where a ROLE exists: ${variants}${neutralRoles.get(cls)}. ` +
            'Steps make a dark-mode or density regression invisible in review.',
        });
      }
    }

    if (wanted.includes('T4')) {
      for (const hit of undeclaredColourUtilities(source, colours, stylesheetClasses)) {
        const siblings = declaredSiblings(hit.name, colours);
        findings.push({
          check: 'T4',
          file,
          line: lineOf(source, hit.index),
          snippet: `${hit.variants}${hit.cls}`,
          reason:
            `\`${hit.cls}\` names the colour \`${hit.name}\`, and no such token exists: ` +
            `${TOKENS_CSS} declares no \`--color-${hit.name}\`, so Tailwind emits nothing ` +
            'and the element renders unstyled. ' +
            (siblings.length > 0
              ? `Declared: ${siblings.join(', ')}.`
              : 'Use a declared role or scale step (rules 2, 4 and 7).'),
        });
      }
    }
  }

  return findings;
}

// The ledger is applied once, in `main`, after `runChecks` returns every finding.

function readLedger() {
  const file = path.join(REPO_ROOT, LEDGER);
  if (!fs.existsSync(file)) return { allow: [] };
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function isSuppressed(finding, ledger) {
  return (ledger.allow ?? []).some(
    (entry) =>
      entry.file === finding.file &&
      entry.check === finding.check &&
      entry.snippet === finding.snippet
  );
}

function staleLedgerEntries(ledger, allFindings) {
  return (ledger.allow ?? []).filter(
    (entry) =>
      !allFindings.some(
        (f) => f.file === entry.file && f.check === entry.check && f.snippet === entry.snippet
      )
  );
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  let all;
  try {
    all = runChecks(opts);
  } catch (error) {
    console.error(`✗ pnpm run tokens:check — ${error.message}`);
    process.exit(1);
  }

  // One list answers two questions: what still needs fixing, and which suppressions are stale.
  const ledger = readLedger();
  const findings = all.filter((f) => !isSuppressed(f, ledger));
  const stale = staleLedgerEntries(ledger, all);

  if (opts.json) {
    console.log(JSON.stringify({ findings, stale }, null, 2));
    process.exit(findings.length + stale.length > 0 ? 1 : 0);
  }

  if (findings.length === 0 && stale.length === 0) {
    const scope = opts.only ? ` (${opts.only} only)` : '';
    console.log(`✓ pnpm run tokens:check — design-language vocabulary is clean${scope}`);
    process.exit(0);
  }

  if (findings.length > 0) {
    const files = new Set(findings.map((f) => f.file));
    console.error(
      `✗ pnpm run tokens:check — ${findings.length} problem(s) in ${files.size} file(s)\n`
    );
    for (const file of files) {
      console.error(`── ${file} ${'─'.repeat(Math.max(0, 62 - file.length))}\n`);
      for (const f of findings.filter((x) => x.file === file)) {
        console.error(`  ✗ [${f.check}] :${f.line} — ${f.snippet}`);
        console.error(`        ${f.reason}\n`);
      }
    }
  }

  for (const entry of stale) {
    console.error(
      `  ✗ [ledger] ${LEDGER} allows ${entry.check} \`${entry.snippet}\` in ${entry.file}, ` +
        'but it is no longer there. Delete the entry.'
    );
  }

  console.error(`\nRun one check with:  pnpm run tokens:check -- --only T1`);
  console.error(`The rules:           packages/react-ui/docs/DESIGN-LANGUAGE.md`);
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
