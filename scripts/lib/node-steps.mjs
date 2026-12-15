/**
 * The repository modules a workflow step runs, as text, so a call moved out of YAML stays judged.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

import { codeOnly } from './code-only.mjs';

const MODULE_PATH = String.raw`(?:\.\/)?[\w.-]+(?:\/[\w.-]+)*\.[cm]?js`;

// `node -e` and `node -p` take a script, not a file.
const RUN_NODE = new RegExp(
  String.raw`(?:^|[\s;&|(\`])node\s+(?:--[\w-]+(?:=\S*)?\s+)*['"]?(${MODULE_PATH})\b`,
  'g'
);
const WORKSPACE_IMPORT = new RegExp(
  String.raw`\$\{process\.env\.GITHUB_WORKSPACE\}\/(${MODULE_PATH})`,
  'g'
);
const RELATIVE_IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)['"](\.\.?\/[^'"]+\.[cm]?js)['"]/gm;

export const MAX_DEPTH = 8;

export function entryModules(text) {
  const found = [
    ...String(text ?? '').matchAll(RUN_NODE),
    ...String(text ?? '').matchAll(WORKSPACE_IMPORT),
  ];
  return [...new Set(found.map((m) => normalize(m[1])))];
}

// One read per file per process: an oracle asks for the same modules once per step.
const parsed = new Map();

function parse(root, rel) {
  const abs = join(root, rel);
  if (!parsed.has(abs)) {
    const source = existsSync(abs) ? codeOnly(readFileSync(abs, 'utf8'), 'js') : null;
    const imports = source === null ? [] : [...source.matchAll(RELATIVE_IMPORT)].map((m) => m[1]);
    parsed.set(abs, { source, imports });
  }
  return parsed.get(abs);
}

/** @returns {{ path: string, source: string }[]} comment-free, entries first, repo paths only */
export function modulesRunBy(root, text) {
  const out = [];
  const seen = new Set();
  const visit = (rel, depth) => {
    if (seen.has(rel) || depth > MAX_DEPTH || rel.startsWith('..')) return;
    const { source, imports } = parse(root, rel);
    if (source === null) return;
    seen.add(rel);
    out.push({ path: rel, source });
    for (const spec of imports) visit(normalize(join(dirname(rel), spec)), depth + 1);
  };
  for (const entry of entryModules(text)) visit(entry, 0);
  return out;
}
