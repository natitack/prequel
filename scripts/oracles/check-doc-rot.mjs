#!/usr/bin/env node
/**
 * The documentation oracle: each copy-pasteable token in a tracked doc resolves against the code.
 * Rules and rationale: docs/oracles.md#documentation-rot
 *   D1  a prose package-manager command must match `packageManager` in package.json.
 *   D2  a documented script must exist in a package.json or turbo.json task.
 *   D3  a repo-anchored path must be tracked, or be a directory or an ignored output.
 *   D4  an imported symbol must be exported by the barrel it names.
 */

/**
 *   D5  a link and its #anchor must resolve against files and rendered heading slugs.
 *   D6  a colour token must be declared inside `@theme`.
 *   D7  coverage numbers in prose must match the vitest thresholds they quote.
 *   D8  a test or file count cannot be asserted in prose, since nothing keeps it true.
 *   D9  every workspace must be reachable from the documentation index.
 *   D10 a product count in prose must match ALL_PRODUCTS.
 */

/**
 *   D11 each external-path and retired-term ledger entry must still hold.
 *   D12 each inline suppression must carry a reason and an expiry, and match something.
 *   D13 an always-loaded file must stay under its byte budget, since every turn pays for it.
 *   D14 a markdown table's rows must carry the header's number of unescaped pipes.
 */

// No deny-list of retired terms: every term proposed during the audit is still live in src/.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { workspaceRoots } from '../lib/workspace-roots.mjs';
import { deadExclusions, excludedDocFilter } from '../lib/doc-exclusions.mjs';

const ALL_CHECKS = [
  'D1',
  'D2',
  'D3',
  'D4',
  'D5',
  'D6',
  'D7',
  'D8',
  'D9',
  'D10',
  'D11',
  'D12',
  'D13',
  'D14',
];

function parseArgs(argv) {
  const opts = { only: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') {
      // pnpm forwards the `--` separator to the script, so `-- --only D13` arrives with it.
      continue;
    }
    if (a === '--json') {
      opts.json = true;
    } else if (a === '--only') {
      opts.only = argv[++i];
    } else if (a.startsWith('--only=')) {
      // Silently ignoring the `=` form would run every check and look like one.
      console.error(`Use a space, not '=':  --only ${a.slice('--only='.length)}`);
      process.exit(2);
    } else {
      console.error(`Unknown argument: ${a}`);
      process.exit(2);
    }
  }
  if (opts.only && !ALL_CHECKS.includes(opts.only)) {
    console.error(`Unknown check '${opts.only}'. Known: ${ALL_CHECKS.join(' ')}`);
    process.exit(2);
  }
  return opts;
}

const REPO = (() => {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (err) {
    // A worktree from another runtime has a gitdir this one cannot read: say so, not dump a stack.
    const why = String(err.stderr ?? err.message).trim();
    console.error(`docs:check: cannot resolve the repository root — ${why}`);
    console.error('  If this worktree was created from the other runtime, work in it from there.');
    process.exit(2);
  }
})();
const git = (args, input) =>
  execFileSync('git', args, { cwd: REPO, encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(REPO, rel), 'utf8'));
const exists = (rel) => fs.existsSync(path.join(REPO, rel));

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Up to `n` nearest names, distance <= 3. Turns a finding into a one-shot fix. */
function nearest(name, candidates, n = 3) {
  return [...candidates]
    .map((c) => [c, levenshtein(name, c)])
    .filter(([, d]) => d <= 3)
    .sort((a, b) => a[1] - b[1])
    .slice(0, n)
    .map(([c]) => c);
}

// `stripped` blanks fenced blocks and inline code while keeping line numbers: shell snippets full
// of link-shaped text would otherwise read as broken links.
function parseMarkdown(src) {
  const lines = src.split('\n');
  const stripped = [];
  const fenceLine = new Array(lines.length).fill(false);
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*(```+|~~~+)/);
    if (m) {
      const tick = m[1][0];
      if (fence === null) fence = tick;
      else if (fence === tick) fence = null;
      fenceLine[i] = true;
      stripped.push('');
      continue;
    }
    fenceLine[i] = fence !== null;
    stripped.push(fence !== null ? '' : lines[i].replace(/`[^`\n]*`/g, ''));
  }
  return { lines, stripped, fenceLine };
}

function codeSpans(line) {
  return [...line.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
}

// Inline, so a suppression moves with the text it covers: a `path:line` list goes stale on reflow.
// Syntax: `<!-- doc-oracle: allow Dn reason="..." expires=YYYY-MM-DD -->`. It covers the next
// fenced block within 5 lines, or else the next 5 lines.

const SUPPRESSION_BUDGET = 10;

/** Where D10's expected count comes from, named once so the message can cite it. */
const PRODUCTS_BARREL = 'packages/product-manifest/src/products/index.ts';

function collectSuppressions(file, { lines, fenceLine }) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(
      /<!--\s*doc-oracle:\s*allow\s+(\w+)(?:\s+reason="([^"]*)")?(?:\s+expires=(\d{4}-\d{2}-\d{2}))?\s*-->/
    );
    if (!m) continue;
    const [, id, reason, expires] = m;
    let end = i + 5;
    for (let j = i + 1; j <= Math.min(i + 5, lines.length - 1); j++) {
      if (/^\s*(```+|~~~+)/.test(lines[j])) {
        let k = j + 1;
        while (k < lines.length && !fenceLine[k]) k++;
        while (k < lines.length && fenceLine[k]) k++;
        end = k;
        break;
      }
    }
    out.push({ file, line: i + 1, id, reason, expires, from: i + 1, to: end + 1, used: 0 });
  }
  return out;
}

function loadGroundTruth() {
  const tracked = git(['ls-files']).trim().split('\n');
  const trackedSet = new Set(tracked);
  const dirSet = new Set();
  for (const f of tracked) {
    let d = path.dirname(f);
    while (d && d !== '.') {
      dirSet.add(d);
      d = path.dirname(d);
    }
  }
  const topLevel = new Set(tracked.map((f) => f.split('/')[0]));

  // Trees in config/doc-oracle.json's `excludedTrees` are excluded, and D11 re-proves them.
  const ledger = exists('config/doc-oracle.json')
    ? readJson('config/doc-oracle.json')
    : { externalPaths: [], retired: [] };
  const isExcluded = excludedDocFilter(ledger);
  const docs = tracked.filter((f) => f.endsWith('.md') && !isExcluded(f));

  const rootPkg = readJson('package.json');
  const packageManager = rootPkg.packageManager ?? '';
  const rootScripts = new Set(Object.keys(rootPkg.scripts ?? {}));

  // Read through the one reader of pnpm-workspace.yaml: a literal root must not expand to its
  // subdirectories, or D2 cannot see `pnpm --filter <name>` commands.
  const workspaceDirs = workspaceRoots(REPO).filter((dir) => trackedSet.has(`${dir}/package.json`));
  const workspaceScripts = new Map(); // pkgName|dir -> Set(script)
  const workspaceNames = new Map(); // pkgName -> dir
  const allScripts = new Set(rootScripts);
  for (const dir of workspaceDirs) {
    const pkg = readJson(`${dir}/package.json`);
    const names = new Set(Object.keys(pkg.scripts ?? {}));
    workspaceScripts.set(dir, names);
    if (pkg.name) {
      workspaceScripts.set(pkg.name, names);
      workspaceNames.set(pkg.name, dir);
    }
    for (const n of names) allScripts.add(n);
  }

  const turboTasks = new Set(Object.keys(readJson('turbo.json').tasks ?? {}));

  // Both barrels are explicit named re-export lists, so a regex reads them exactly (D4 asserts it).
  const barrels = {};
  for (const [spec, rel] of [
    ['@workers/shared', 'packages/shared/src/index.ts'],
    ['@workers/react-ui', 'packages/react-ui/src/index.ts'],
  ]) {
    if (!exists(rel)) continue;
    const src = fs.readFileSync(path.join(REPO, rel), 'utf8');
    const names = new Set();
    for (const m of src.matchAll(/^export\s+(?:type\s+)?\{([^}]*)\}/gms)) {
      for (const raw of m[1].split(',')) {
        const t = raw.trim().replace(/^type\s+/, '');
        if (!t) continue;
        const asIdx = t.indexOf(' as ');
        names.add((asIdx >= 0 ? t.slice(asIdx + 4) : t).trim());
      }
    }
    barrels[spec] = { file: rel, names, hasStar: /^export\s+\*/m.test(src) };
  }

  // From @theme, not cn.ts: `accent` has no numeric steps here, so `bg-accent-9` is not valid.
  const tokens = new Set();
  const tokenFiles = [];
  for (const f of tracked.filter((f) => f.endsWith('.css'))) {
    const src = fs.readFileSync(path.join(REPO, f), 'utf8');
    if (!src.includes('@theme')) continue;
    tokenFiles.push(f);
    let depth = 0;
    let inTheme = false;
    for (const line of src.split('\n')) {
      if (!inTheme && /@theme[^{]*\{/.test(line)) {
        inTheme = true;
        depth = 1;
        continue;
      }
      if (!inTheme) continue;
      depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
      if (depth <= 0) {
        inTheme = false;
        continue;
      }
      const m = line.match(/^\s*--color-([a-z0-9-]+)\s*:/);
      if (m) tokens.add(m[1]);
    }
  }

  // Coverage thresholds, per workspace.
  const coverage = new Map(); // workspaceDir -> [{statements,branches,functions,lines}]
  for (const f of tracked.filter((f) => /vitest\.config[^/]*\.(ts|mts|js)$/.test(f))) {
    const ws = workspaceDirs.find((d) => f.startsWith(`${d}/`));
    if (!ws) continue;
    const src = fs.readFileSync(path.join(REPO, f), 'utf8');
    const block = src.match(/thresholds\s*:\s*\{([^}]*)\}/s);
    if (!block) continue;
    const t = {};
    for (const m of block[1].matchAll(/(statements|branches|functions|lines)\s*:\s*(\d+)/g)) {
      t[m[1]] = Number(m[2]);
    }
    if (Object.keys(t).length === 0) continue;
    if (!coverage.has(ws)) coverage.set(ws, []);
    coverage.get(ws).push({ file: f, t });
  }

  // Directories whose own build runs npm, from the Dockerfiles that run it.
  const npmNativeDirs = tracked
    .filter((f) => path.basename(f) === 'Dockerfile')
    .filter((f) => /^\s*RUN\s+npm\s/m.test(fs.readFileSync(path.join(REPO, f), 'utf8')))
    .map((f) => path.dirname(f));

  // Counts the registered array, not files: a product file missing from ALL_PRODUCTS is no product.
  // `check:product-wiring --only C1` gates the barrel on the directory: no undercount.
  let productCount = 0;
  if (exists(PRODUCTS_BARREL)) {
    const m = fs
      .readFileSync(path.join(REPO, PRODUCTS_BARREL), 'utf8')
      .match(/ALL_PRODUCTS[^=]*=\s*\[([^\]]*)\]/s);
    if (m) productCount = m[1].split(',').filter((s) => s.trim()).length;
  }

  return {
    tracked,
    trackedSet,
    dirSet,
    topLevel,
    docs,
    packageManager,
    rootScripts,
    workspaceScripts,
    workspaceNames,
    workspaceDirs,
    allScripts,
    turboTasks,
    barrels,
    tokens,
    tokenFiles,
    coverage,
    npmNativeDirs,
    ledger,
    productCount,
  };
}

/** One batched call, not one per path. */
function ignoredSubset(paths) {
  if (paths.length === 0) return new Set();
  try {
    const out = execFileSync('git', ['check-ignore', '--stdin'], {
      cwd: REPO,
      encoding: 'utf8',
      input: paths.join('\n'),
    });
    return new Set(out.trim().split('\n').filter(Boolean));
  } catch {
    return new Set(); // exit 1 == nothing ignored
  }
}

export function headingSlugs(src) {
  const { lines, fenceLine } = parseMarkdown(src);
  const slugs = new Set();
  for (let i = 0; i < lines.length; i++) {
    if (fenceLine[i]) continue;
    const m = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (m) {
      const slug = m[1]
        .replace(/`/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        // One hyphen per space, as GitHub renders it: `a — b` is `a--b`.
        .replace(/\s/g, '-');
      if (slug) slugs.add(slug);
    }
    for (const a of lines[i].matchAll(/<a\s+(?:name|id)=["']([^"']+)["']/g)) slugs.add(a[1]);
  }
  return slugs;
}

export function run(opts) {
  const gt = loadGroundTruth();
  const findings = [];
  const suppressions = [];
  const wanted = (id) => !opts.only || opts.only === id;

  const add = (id, file, line, msg, fix) => findings.push({ id, file, line, msg, fix });

  const parsed = new Map();
  for (const f of gt.docs) {
    const src = fs.readFileSync(path.join(REPO, f), 'utf8');
    const p = parseMarkdown(src);
    parsed.set(f, { src, ...p });
    suppressions.push(...collectSuppressions(f, p));
  }

  const pathCandidates = []; // {file,line,token}

  for (const [file, { lines, stripped }] of parsed) {
    // A container builds from its own package.json with no lockfile in its context, so `RUN npm`
    // is right there. Derived from the Dockerfile: a container moved to pnpm loses the exemption.
    const npmIsNative = gt.npmNativeDirs.some((d) => file.startsWith(`${d}/`));
    // A doc inside a workspace speaks from inside it: its snippets `cd` first, so D2 and D3 also
    // resolve against that workspace root.
    const ownWorkspace = gt.workspaceDirs.find((d) => file.startsWith(`${d}/`));

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const ln = i + 1;

      if (wanted('D1') && gt.packageManager.startsWith('pnpm@') && !npmIsNative) {
        for (const m of raw.matchAll(
          /(?<!\w)(?<!npx )(npm|yarn|bun)\s+(run|test|install|ci|exec|add|start|audit|publish)\b/g
        )) {
          add(
            'D1',
            file,
            ln,
            `\`${m[0]}\` in a ${gt.packageManager} repo (package.json "packageManager").`,
            `Replace with: pnpm ${m[2] === 'ci' ? 'install --frozen-lockfile' : m[2]}`
          );
        }
      }

      if (wanted('D2')) {
        const seen = new Set();
        // A template such as `pnpm --filter {name} run test` makes no claim about the repo.
        const isTemplate = (s) => /[{}<>]/.test(s) || s.endsWith(':');
        const cite = (name, scope) => {
          if (!name || isTemplate(name)) return;
          if (scope && isTemplate(scope)) return;
          const key = `${scope ?? ''}|${name}`;
          if (seen.has(key)) return;
          seen.add(key);
          const names = scope ? (gt.workspaceScripts.get(scope) ?? new Set()) : gt.rootScripts;
          if (names.has(name)) return;
          // Unscoped, inside a workspace that defines it: the snippet cd'd there.
          if (!scope && ownWorkspace && gt.workspaceScripts.get(ownWorkspace)?.has(name)) return;
          // Defined in exactly one workspace: the reference lacks its --filter, so name the owner.
          if (!scope) {
            const owners = gt.workspaceDirs.filter((d) => gt.workspaceScripts.get(d)?.has(name));
            if (owners.length) {
              add(
                'D2',
                file,
                ln,
                `\`pnpm run ${name}\` does not resolve from the repo root.`,
                `It is defined in ${owners.join(', ')}. Use \`pnpm --filter ${
                  gt.workspaceDirs.includes(owners[0]) ? owners[0].split('/')[1] : owners[0]
                } run ${name}\`, or cd into the workspace.`
              );
              return;
            }
          }
          const near = nearest(name, scope ? names : gt.rootScripts);
          add(
            'D2',
            file,
            ln,
            `script \`${name}\` does not exist${scope ? ` in ${scope}` : ''}.`,
            near.length
              ? `Nearest: ${near.join(', ')}. Either fix the reference or delete it.`
              : `No similar script exists. Delete the reference.`
          );
        };
        for (const m of raw.matchAll(/pnpm\s+(?:--filter|-F)\s+(\S+)\s+run\s+([a-z][\w:.-]*)/g)) {
          cite(m[2], m[1]);
        }
        for (const m of raw.matchAll(/pnpm\s+run\s+([a-z][\w:.-]*)/g)) cite(m[1]);
        // A colon-bearing token is never a pnpm builtin, so no builtin allow-list is needed.
        for (const m of raw.matchAll(/pnpm\s+([a-z][\w.-]*:[\w:.-]+)/g)) cite(m[1]);
        for (const m of raw.matchAll(/turbo\s+run\s+([a-z][\w:.-]*)/g)) {
          if (!gt.turboTasks.has(m[1])) {
            add(
              'D2',
              file,
              ln,
              `turbo task \`${m[1]}\` is not defined in turbo.json.`,
              `Defined tasks: ${[...gt.turboTasks].join(', ')}`
            );
          }
        }
      }

      if (wanted('D3')) {
        for (const span of codeSpans(raw)) {
          if (!span.includes('/')) continue;
          if (/[{}<>*\s|]/.test(span)) continue; // templates, globs, prose
          if (/^(https?:|@|\.{1,2}\/|~)/.test(span)) continue;
          if (span.includes('://')) continue;
          // Placeholder names in "how to add a new X" guides are not claims.
          if (span.split('/').some((seg) => /^(my|your|example|new)-/.test(seg))) continue;
          const first = span.split('/')[0];
          if (!gt.topLevel.has(first) && !first.startsWith('.')) continue;
          pathCandidates.push({
            file,
            line: ln,
            token: span.replace(/[:#].*$/, ''),
            ownWorkspace,
          });
        }
      }

      if (wanted('D4')) {
        const im = raw.match(/^\s*(?:import|export)\s+(?:type\s+)?\{([^}]*)\}/);
        if (im) {
          let spec = null;
          for (let j = i; j < Math.min(i + 12, lines.length); j++) {
            const fm = lines[j].match(/from\s+['"]([^'"]+)['"]/);
            if (fm) {
              spec = fm[1];
              break;
            }
          }
          const barrel = spec && gt.barrels[spec];
          if (barrel) {
            let body = im[1];
            if (!raw.includes('}')) {
              for (let j = i + 1; j < Math.min(i + 12, lines.length); j++) {
                body += `\n${lines[j]}`;
                if (lines[j].includes('}')) break;
              }
              body = body.split('}')[0];
            }
            for (const rawName of body.split(',')) {
              const name = rawName
                .trim()
                .replace(/^type\s+/, '')
                .split(' as ')[0]
                .trim();
              if (!name || /^(my|your|example)[A-Z_]/.test(name)) continue;
              if (barrel.names.has(name)) continue;
              const near = nearest(name, barrel.names);
              add(
                'D4',
                file,
                ln,
                `\`${name}\` is not exported from ${spec}.`,
                near.length
                  ? `Nearest: ${near.join(', ')}. (${barrel.file} exports ${barrel.names.size} names.)`
                  : `No similarly-named export exists — the symbol was removed along with its feature, not renamed. Delete or rewrite the reference; the full list of ${barrel.names.size} exports is ${barrel.file}.`
              );
            }
          }
        }
      }

      if (wanted('D6') && gt.tokens.size > 0) {
        for (const m of raw.matchAll(
          /(?:^|[\s"'`([])(?:[a-z-]+:)*(?:bg|text|border|ring|from|via|to|fill|stroke|outline|decoration|divide|placeholder|caret)-([a-z][a-z0-9-]*-\d{1,2})(?![\w-])/g
        )) {
          const tok = m[1];
          if (gt.tokens.has(tok)) continue;
          // `ring-offset-2` is a width: the `ring-` prefix captures `offset-2`, so skip it.
          // A real ring-offset colour such as `ring-offset-primary-9` is still checked.
          if (/^offset-\d{1,2}$/.test(tok)) continue;
          // Suggest the real scales at the same step: the nearest name is an unrelated token.
          const step = tok.match(/^(.*)-(\d{1,2})$/);
          const sameStep = step
            ? [...gt.tokens].filter((t) => t.endsWith(`-${step[2]}`) && !/-\d+-\d+$/.test(t))
            : [];
          const suggestion = sameStep.length
            ? `Scales at step ${step[2]}: ${sameStep.join(', ')}.`
            : nearest(tok, gt.tokens).length
              ? `Likely intent: ${nearest(tok, gt.tokens).join(', ')}.`
              : '';
          add(
            'D6',
            file,
            ln,
            `\`${tok}\` is not a color token in this design system.`,
            `${suggestion} Valid tokens are the --color-* declared inside @theme (${gt.tokenFiles.join(', ')}). The accent/gray/error scales were renamed primary/neutral/destructive; \`accent\` survives only as a single shadcn token with no numeric steps, so \`bg-accent\` is valid and \`bg-accent-9\` is not. This exact rot shipped a production bug — see bc44c4ca.`
          );
        }
      }

      // Product counts in prose go stale when a product lands. Only nouns that can only mean a
      // product are matched; any other phrase takes a `doc-oracle: allow D10` suppression.
      if (wanted('D10') && gt.productCount > 0) {
        const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
        const NOUNS =
          '(?:products|apps|SPAs|SPA apps|SPA workers|SPA hosts|SPA app workers|frontend apps)';
        // Two lines, because prose wraps: `all three` may end one line and start the next.
        const window = stripped[i] + ' ' + (stripped[i + 1] ?? '');
        for (const m of window.matchAll(
          new RegExp(`\\b(one|two|three|four|five|six|\\d+)\\s+${NOUNS}\\b`, 'gi')
        )) {
          if (m.index >= stripped[i].length) continue;
          const word = m[1].toLowerCase();
          const claimed = WORDS[word] ?? Number(word);
          if (!Number.isFinite(claimed) || claimed === gt.productCount) continue;
          add(
            'D10',
            file,
            ln,
            `"${m[0]}" — there are ${gt.productCount} products.`,
            `ALL_PRODUCTS in @workers/product-manifest has ${gt.productCount}. Update the count, or suppress with <!-- doc-oracle: allow D10 reason="..." --> if this counts something else.`
          );
        }
      }

      if (wanted('D8')) {
        for (const m of raw.matchAll(/\b(\d+)\+?\s+(tests|test cases|specs)\b/g)) {
          add(
            'D8',
            file,
            ln,
            `"${m[0]}": docs may not assert a test count.`,
            `Only running the suite can verify it, and it is wrong the day after it is written. Delete the number.`
          );
        }
        const cnt = raw.match(/\((\d+)\s+files?\)/);
        if (cnt) {
          const glob = codeSpans(raw).find((s) => s.includes('*'));
          if (glob) {
            const wsDir = gt.workspaceDirs.find((d) => file.startsWith(`${d}/`));
            for (const base of [wsDir, '']) {
              if (base === undefined) continue;
              const full = base ? `${base}/${glob}` : glob;
              let actual = 0;
              try {
                const out = git(['ls-files', '--', full]).trim();
                actual = out ? out.split('\n').length : 0;
              } catch {
                /* ignore */
              }
              if (actual > 0) {
                if (actual !== Number(cnt[1])) {
                  add(
                    'D8',
                    file,
                    ln,
                    `\`${glob}\` (${cnt[1]} files) — there are ${actual}.`,
                    `Prefer removing the count: it is wrong again on the next one.`
                  );
                }
                break;
              }
            }
          }
        }
      }

      if (wanted('D7')) {
        const nums = [...raw.matchAll(/(\d{1,3})%\s*(statements|branches|functions|lines)/g)];
        if (nums.length >= 2) {
          let ws = gt.workspaceDirs.find((d) => file.startsWith(`${d}/`));
          if (!ws) {
            const named = gt.workspaceDirs.find((d) => {
              const base = d.split('/')[1];
              return new RegExp(`(^|[\\s|\`])${base}\\b`).test(raw);
            });
            ws = named;
          }
          const configs = ws && gt.coverage.get(ws);
          if (configs && configs.length) {
            const claimed = Object.fromEntries(nums.map((m) => [m[2], Number(m[1])]));
            const ok = configs.some(({ t }) =>
              Object.entries(claimed).every(([k, v]) => t[k] === undefined || t[k] === v)
            );
            if (!ok) {
              const c = configs[0];
              add(
                'D7',
                file,
                ln,
                `coverage numbers disagree with ${ws}'s vitest config.`,
                `Doc says ${nums.map((m) => `${m[1]}% ${m[2]}`).join(' / ')}; ${c.file} says ${Object.entries(
                  c.t
                )
                  .map(([k, v]) => `${v} ${k}`)
                  .join(' / ')}. The config is the source of truth.`
              );
            }
          }
        }
      }
    }

    if (wanted('D5')) {
      for (let i = 0; i < stripped.length; i++) {
        for (const m of stripped[i].matchAll(/\]\(([^)\s]+)\)/g)) {
          const target = m[1];
          if (/^(https?:|mailto:|data:|tel:)/.test(target)) continue;
          const [rel, frag] = target.split('#');
          let resolved = null;
          if (rel) {
            resolved = rel.startsWith('/')
              ? rel.slice(1)
              : path.posix.normalize(path.posix.join(path.dirname(file), rel));
            resolved = resolved.replace(/\/$/, '');
            if (!gt.trackedSet.has(resolved) && !gt.dirSet.has(resolved)) {
              add('D5', file, i + 1, `link target \`${target}\` does not exist.`, null);
              continue;
            }
          }
          if (frag) {
            const anchorFile = rel ? resolved : file;
            if (anchorFile.endsWith('.md') && gt.trackedSet.has(anchorFile)) {
              const slugs = headingSlugs(fs.readFileSync(path.join(REPO, anchorFile), 'utf8'));
              if (!slugs.has(frag)) {
                const near = nearest(frag, slugs);
                add(
                  'D5',
                  file,
                  i + 1,
                  `anchor \`#${frag}\` does not exist in ${anchorFile}.`,
                  near.length ? `Nearest heading: ${near.map((s) => `#${s}`).join(', ')}.` : null
                );
              }
            }
          }
        }
      }
    }
  }

  if (wanted('D3') && pathCandidates.length) {
    const resolves = (p) => gt.trackedSet.has(p) || gt.dirSet.has(p.replace(/\/$/, ''));
    const unresolved = pathCandidates.filter(
      (c) => !resolves(c.token) && !(c.ownWorkspace && resolves(`${c.ownWorkspace}/${c.token}`))
    );
    const external = gt.ledger.externalPaths ?? [];
    const stillUnresolved = unresolved.filter(
      (c) => !external.some((e) => c.token.startsWith(e.prefix))
    );
    const ignored = ignoredSubset([...new Set(stillUnresolved.map((c) => c.token))]);
    for (const c of stillUnresolved) {
      if (ignored.has(c.token)) continue;
      const first = c.token.split('/')[0];
      const second = c.token.split('/')[1];
      const isWorkspaceish = (first === 'workers' || first === 'packages') && second;
      const known = isWorkspaceish && gt.workspaceDirs.includes(`${first}/${second}`);
      add(
        'D3',
        c.file,
        c.line,
        `path \`${c.token}\` does not exist.`,
        isWorkspaceish && !known
          ? `\`${first}/${second}\` is not a workspace. If it lives in a sibling repo, add it to config/doc-oracle.json "externalPaths".`
          : `Nothing tracked at that path. Fix it or delete the reference.`
      );
    }
  }

  if (wanted('D9')) {
    const indexFile = 'docs/README.md';
    if (gt.trackedSet.has(indexFile)) {
      const { stripped } =
        parsed.get(indexFile) ?? parseMarkdown(fs.readFileSync(path.join(REPO, indexFile), 'utf8'));
      const linked = new Set();
      for (const line of stripped) {
        for (const m of line.matchAll(/\]\(([^)\s]+)\)/g)) {
          const t = m[1].split('#')[0];
          if (!t || /^(https?:|mailto:)/.test(t)) continue;
          const r = t.startsWith('/')
            ? t.slice(1)
            : path.posix.normalize(path.posix.join('docs', t));
          linked.add(r);
        }
      }
      const missing = [];
      for (const ws of gt.workspaceDirs) {
        const reachable = [...linked].some((l) => l === ws || l.startsWith(`${ws}/`));
        if (reachable) continue;
        const hasDocs =
          gt.trackedSet.has(`${ws}/README.md`) || gt.trackedSet.has(`${ws}/AGENTS.md`);
        missing.push({ ws, hasDocs });
      }
      for (const { ws, hasDocs } of missing) {
        add(
          'D9',
          indexFile,
          1,
          `${ws} is not reachable from the documentation index.`,
          hasDocs
            ? `Add a row linking ${gt.trackedSet.has(`${ws}/README.md`) ? `/${ws}/README.md` : `/${ws}/AGENTS.md`}.`
            : `${ws} has neither README.md nor AGENTS.md — create one, then index it.`
        );
      }
    }
  }

  // D13 asks what a file costs, not whether it is true: these files load into every AI request.
  // Each budget is committed, and each entry must name a tracked file, so a budget cannot rot.
  if (wanted('D13')) {
    for (const e of gt.ledger.alwaysLoaded ?? []) {
      const doc = parsed.get(e.file);
      if (!doc) {
        add(
          'D13',
          'config/doc-oracle.json',
          1,
          `alwaysLoaded entry \`${e.file}\` is not a tracked markdown file.`,
          `Fix the path or delete the entry — a budget on a file that does not exist gates nothing.`
        );
        continue;
      }
      const bytes = Buffer.byteLength(doc.src);
      if (bytes <= e.maxBytes) continue;
      // Padding and content need opposite fixes, and a byte count cannot tell them apart.
      // Prettier pads every cell in a column to its widest, so one long cell inflates every row.
      const padding = bytes - Buffer.byteLength(doc.src.replace(/ {2,}/g, ' '));
      const worst = [...doc.src.matchAll(/^## .*$/gm)]
        .map((m, i, all) => ({
          heading: m[0].slice(3),
          size: (all[i + 1]?.index ?? doc.src.length) - m.index,
        }))
        .sort((a, b) => b.size - a.size)
        .slice(0, 3)
        .map((x) => `${x.heading} (${(x.size / 1024).toFixed(1)} KB)`)
        .join(', ');
      add(
        'D13',
        e.file,
        1,
        `${bytes} bytes, over its ${e.maxBytes}-byte budget by ${bytes - e.maxBytes} ` +
          `(${Math.round((padding / bytes) * 100)}% is table-alignment padding).`,
        `Every AI harness inlines this file into EVERY request, so this is paid on every ` +
          `turn. Largest sections: ${worst}. Move the measured evidence beside the thing it ` +
          `describes and link to it — a plain markdown link, NOT an @path import, which would ` +
          `re-inline it. If the padding share is high, one table cell has grown into an essay ` +
          `and prettier is padding every other row to match: make that column narrow and put ` +
          `the prose in a docs/ file. Raising maxBytes in config/doc-oracle.json is the last ` +
          `resort, not the first, and belongs in the commit that justifies it.`
      );
    }
  }

  if (wanted('D11')) {
    for (const e of deadExclusions(gt.ledger, gt.tracked)) {
      add(
        'D11',
        'config/doc-oracle.json',
        1,
        `excludedTrees entry \`${e.glob}\` matches no tracked markdown.`,
        `The tree moved or emptied, so the exclusion now hides nothing. Delete the entry.`
      );
    }
    for (const e of gt.ledger.externalPaths ?? []) {
      const shadowed = gt.tracked.some((f) => f.startsWith(e.prefix));
      if (shadowed) {
        add(
          'D11',
          'config/doc-oracle.json',
          1,
          `externalPaths entry \`${e.prefix}\` now resolves in this repo.`,
          `The exemption has become a shadow that hides real breakage. Delete the entry.`
        );
      }
      const used = gt.docs.some((f) =>
        fs.readFileSync(path.join(REPO, f), 'utf8').includes(e.prefix)
      );
      if (!used) {
        add(
          'D11',
          'config/doc-oracle.json',
          1,
          `externalPaths entry \`${e.prefix}\` is unused.`,
          `No doc references it. Delete the entry.`
        );
      }
    }
    for (const r of gt.ledger.retired ?? []) {
      let hits = '';
      try {
        hits = git(['grep', '-l', '-F', r.term, '--', ':!*.md']).trim();
      } catch {
        /* no hits */
      }
      if (hits) {
        const files = hits.split('\n');
        add(
          'D11',
          'config/doc-oracle.json',
          1,
          `\`${r.term}\` is listed as retired but appears in ${files.length} source file(s).`,
          `e.g. ${files[0]}. It is not retired. Delete the ledger entry.`
        );
      } else {
        for (const f of gt.docs) {
          const src = fs.readFileSync(path.join(REPO, f), 'utf8').split('\n');
          src.forEach((line, i) => {
            if (line.includes(r.term)) {
              add(
                'D11',
                f,
                i + 1,
                `\`${r.term}\` is retired${r.note ? ` (${r.note})` : ''}.`,
                null
              );
            }
          });
        }
      }
    }
  }

  // Pass the whole parse, not `lines`: a caller given bare lines cannot skip fenced blocks.
  if (wanted('D14')) {
    for (const [file, parse] of parsed) {
      for (const e of tableRaggedErrors(parse)) add('D14', file, e.line, e.msg, e.fix);
    }
  }

  const kept = [];
  for (const f of findings) {
    const s = suppressions.find(
      (s) => s.file === f.file && s.id === f.id && f.line >= s.from && f.line <= s.to
    );
    if (s) s.used++;
    else kept.push(f);
  }
  if (wanted('D12')) {
    const today = new Date().toISOString().slice(0, 10);
    for (const s of suppressions) {
      if (!s.reason) {
        kept.push({
          id: 'D12',
          file: s.file,
          line: s.line,
          msg: `suppression has no reason=.`,
          fix: `Add reason="…" and expires=YYYY-MM-DD.`,
        });
      }
      if (!s.expires) {
        kept.push({
          id: 'D12',
          file: s.file,
          line: s.line,
          msg: `suppression has no expires=.`,
          fix: `Add expires=YYYY-MM-DD.`,
        });
      } else if (s.expires < today) {
        kept.push({
          id: 'D12',
          file: s.file,
          line: s.line,
          msg: `suppression expired on ${s.expires}.`,
          fix: `Fix the underlying rot or re-justify with a new date.`,
        });
      }
      // Only meaningful when the check this suppresses ran: under `--only D12` nothing else runs.
      if (s.used === 0 && wanted(s.id)) {
        kept.push({
          id: 'D12',
          file: s.file,
          line: s.line,
          msg: `suppression matched nothing.`,
          fix: `The rot it covered is fixed. Delete the comment.`,
        });
      }
    }
    if (suppressions.length > SUPPRESSION_BUDGET) {
      kept.push({
        id: 'D12',
        file: 'config/doc-oracle.json',
        line: 1,
        msg: `${suppressions.length} suppressions, budget is ${SUPPRESSION_BUDGET}.`,
        fix: `The suppression budget is spent — either a check is wrong or the docs are. Fix one of them.`,
      });
    }
  }

  // D4 precondition: silently under-reporting is how an oracle becomes decoration.
  if (wanted('D4')) {
    for (const [spec, b] of Object.entries(gt.barrels)) {
      if (b.hasStar) {
        kept.push({
          id: 'D4',
          file: b.file,
          line: 1,
          msg: `cannot verify ${spec} — the barrel now uses \`export *\`.`,
          fix: `The export set is no longer parseable without a compile. Either keep the barrel explicit, or delete D4.`,
        });
      }
    }
  }

  return { findings: kept, suppressions, gt };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { findings, suppressions, gt } = run(opts);

  if (opts.json) {
    // process.exitCode, not exit(): exit() can truncate a piped --json stdout.
    console.log(JSON.stringify({ findings, checked: gt.docs.length }, null, 2));
    process.exitCode = findings.length ? 1 : 0;
    return;
  }

  if (findings.length === 0) {
    console.log(
      `✓ pnpm run docs:check — ${gt.docs.length} docs, no rot` +
        (opts.only ? ` (${opts.only} only)` : '')
    );
    return;
  }

  const byFile = new Map();
  for (const f of findings) {
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file).push(f);
  }
  console.log(`✗ pnpm run docs:check — ${findings.length} problem(s) in ${byFile.size} file(s)\n`);
  for (const [file, fs_] of [...byFile].sort()) {
    const bar = '─'.repeat(Math.max(4, 68 - file.length));
    console.log(`── ${file} ${bar}\n`);
    for (const f of fs_.sort((a, b) => a.line - b.line)) {
      console.log(`  ✗ [${f.id}] :${f.line} — ${f.msg}`);
      if (f.fix) {
        for (const line of String(f.fix).match(/.{1,86}(\s|$)/g) ?? [f.fix]) {
          console.log(`        ${line.trim()}`);
        }
      }
    }
    console.log('');
  }
  const used = suppressions.filter((s) => s.used > 0).length;
  console.log(`${findings.length} error(s), ${used} suppression(s) in use.`);
  console.log(`Run one check with:  pnpm run docs:check -- --only D6`);
  console.log(`Machine-readable:    pnpm run docs:check -- --json`);
  process.exitCode = 1;
}

// A row carries one more unescaped pipe than it has cells: `| A | B |` is three pipes, two cells.
// Counts run on raw lines, since `stripped` blanks inline code, and fenced lines are skipped.
// A row must start with `|`, so a table inside a blockquote or a list is not checked.
export function tableRaggedErrors({ lines, fenceLine }) {
  // No default for `fenceLine`: an empty default would make every line unfenced, silently.
  if (!Array.isArray(fenceLine)) {
    throw new TypeError(
      'tableRaggedErrors needs the whole parseMarkdown result — pass { lines, fenceLine }, not { lines }'
    );
  }
  // Unescaped-pipe count: a '|' not preceded by '\'.
  const countPipes = (row) => {
    let n = 0;
    for (let k = 0; k < row.length; k++) {
      if (row[k] === '|' && row[k - 1] !== '\\') n++;
    }
    return n;
  };
  const isRow = (k) => !fenceLine[k] && lines[k].trimStart().startsWith('|');

  const out = [];
  let i = 0;
  while (i < lines.length) {
    if (!isRow(i)) {
      i++;
      continue;
    }
    const start = i;
    while (i < lines.length && isRow(i)) i++;
    const rows = lines.slice(start, i);
    if (rows.length < 2) continue;
    const counts = rows.map(countPipes);
    if (counts.some((c) => c !== counts[0])) {
      const unique = [...new Set(counts)].join(', ');
      const k = counts.findIndex((c) => c !== counts[0]);
      out.push({
        line: start + k + 1,
        msg: `ragged table — cell counts differ (${unique}); a renderer silently drops the extra cells`,
        fix: `give every row the same number of unescaped | as the header row on line ${start + 1}, or escape a literal pipe as \\|`,
      });
    }
  }
  return out;
}

// Runs only as a CLI: the argv test is the whole guard. Checking `VITEST` would let a spawned
// run exit 0 without checking anything, a fail-open gate.
if (process.argv[1]?.endsWith('check-doc-rot.mjs')) {
  main();
}
