/** Text scan of workflow files for the jobs they declare, shared by every check. No YAML parse. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { codeOnly } from './code-only.mjs';

export const WORKFLOW_DIR = '.github/workflows';

/** Blanks out comments, keeping line numbers; a `#` inside quotes is not a comment. */
export function stripComments(text) {
  return codeOnly(text, 'yaml');
}

/** One `permissions:` value: `{}`, `'read-all'`/`'write-all'`, or a `{scope: level}` map. */
function parsePermissionsValue(lines, i, keyIndent) {
  const inline = lines[i].trim().replace(/^permissions:\s*/, '');
  if (inline === '{}') return {};
  if (inline === 'read-all' || inline === 'write-all') return inline;
  const inlineMap = /^\{(.+)\}$/.exec(inline);
  if (inlineMap) {
    const map = {};
    for (const pair of inlineMap[1].split(',')) {
      const [k, v] = pair.split(':').map((s) => s.trim());
      if (k && v) map[k] = v;
    }
    return map;
  }
  const map = {};
  for (let j = i + 1; j < lines.length; j++) {
    const line = lines[j];
    if (!line.trim()) continue;
    const ind = line.length - line.trimStart().length;
    if (ind <= keyIndent) break;
    const kv = /^\s*([\w-]+):\s*(\S+)\s*$/.exec(line);
    if (kv) map[kv[1]] = kv[2];
  }
  return map;
}

/** The workflow-level `permissions:` block, or null. A job-level block replaces it. */
export function workflowPermissions(source) {
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (/^permissions:/.test(lines[i])) {
      return { value: parsePermissionsValue(lines, i, 0), line: i + 1 };
    }
  }
  return null;
}

/**
 * Every job declared by one workflow's source; `delegates` jobs ignore `timeout-minutes`.
 * @returns {{id: string, line: number, name: string|null, bounded: boolean,
 *            timeoutMinutes: number|null, delegates: boolean,
 *            permissions: object|string|null, permissionsLine: number|null}[]}
 */
export function jobsIn(source) {
  const lines = source.split('\n');
  const jobs = [];
  let topLevel = null;
  let current = null;

  const finish = () => {
    if (current) jobs.push(current);
    current = null;
  };

  lines.forEach((line, i) => {
    if (!line.trim() || line.trim().startsWith('#')) return;

    const top = /^([A-Za-z_][\w-]*):/.exec(line);
    if (top) {
      finish();
      topLevel = top[1];
      return;
    }

    if (topLevel !== 'jobs') return;

    const jobStart = /^ {2}([\w-]+):\s*$/.exec(line);
    if (jobStart) {
      finish();
      current = {
        id: jobStart[1],
        line: i + 1,
        name: null,
        bounded: false,
        timeoutMinutes: null,
        delegates: false,
        permissions: null,
        permissionsLine: null,
      };
      return;
    }

    if (!current) return;

    // The value is captured, not just its presence: `timeout-minutes: 4000` must fail too.
    const t = /^ {4}timeout-minutes:\s*(\d+)\s*$/.exec(line);
    if (t) {
      current.bounded = true;
      current.timeoutMinutes = Number(t[1]);
    } else if (/^ {4}timeout-minutes:/.test(line)) {
      // An expression is not knowable offline, so no budget can be derived for it.
      current.bounded = true;
    }

    const n = /^ {4}name:\s*(.+?)\s*$/.exec(line);
    if (n && current.name === null) current.name = n[1].replace(/^['"]|['"]$/g, '');

    if (/^ {4}permissions:/.test(line)) {
      current.permissions = parsePermissionsValue(lines, i, 4);
      current.permissionsLine = i + 1;
    }

    if (/^ {4}uses:/.test(line)) current.delegates = true;
  });

  finish();
  return jobs;
}

/** The top-level `name:`, unquoted, or null: `gh run list` reports this, not the file path. */
function workflowDisplayName(source) {
  const m = /^name:\s*(.+?)\s*$/m.exec(source);
  return m ? m[1].replace(/^['"]|['"]$/g, '') : null;
}

export function allWorkflows(root = '.') {
  const dir = join(root, WORKFLOW_DIR);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    .sort()
    .map((file) => {
      const path = join(WORKFLOW_DIR, file);
      const source = readFileSync(join(root, path), 'utf8');
      return { file, path, name: workflowDisplayName(source), jobs: jobsIn(source) };
    });
}

/** The API job names a `name:` stands for: an expression is any text, the rest is literal. */
export function jobNamePattern(shown) {
  const literal = shown
    .split(/\$\{\{[^}]*\}\}/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${literal.join('.+')}$`);
}
