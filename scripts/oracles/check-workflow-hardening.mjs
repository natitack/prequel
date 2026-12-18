#!/usr/bin/env node
/**
 * Workflow hardening: W1 pins every external `uses:` to a 40-hex commit, W2 declares
 * `permissions:`, W3 keeps free text out of script bodies. See docs/oracles.md#workflow-hardening.
 * A tag is a pointer its owner can move, so `@v5` runs whatever it names on the day of the run.
 * `${{ }}` in a `run:` body is substituted before the shell reads it, so the value becomes code.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ACTIONS_DIR, resolveLocalAction } from '../lib/local-actions.mjs';
import { WORKFLOW_DIR, stripComments, workflowPermissions } from '../lib/workflow-jobs.mjs';

const PINNED = /^[0-9a-f]{40}$/;

export function unpinnedUses(text) {
  const found = [];
  String(text ?? '')
    .split('\n')
    .forEach((raw, i) => {
      const m = /^\s*(?:- )?uses:\s*['"]?([^\s'"#]+)/.exec(raw);
      if (!m) return;
      const ref = m[1];
      if (ref.startsWith('./') || ref.startsWith('docker://')) return;
      const at = ref.lastIndexOf('@');
      if (at === -1 || !PINNED.test(ref.slice(at + 1))) found.push({ line: i + 1, ref });
    });
  return found;
}

function onBlock(text) {
  const lines = stripComments(String(text ?? '')).split('\n');
  const start = lines.findIndex((l) => /^(on|'on'|"on"):/.test(l));
  if (start === -1) return { head: '', body: [] };
  const body = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\S/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return { head: lines[start].replace(/^[^:]+:/, '').trim(), body };
}

export function triggersOf(text) {
  const { head, body } = onBlock(text);
  if (head)
    return head
      .replace(/[[\]'"]/g, '')
      .split(/[\s,]+/)
      .filter(Boolean);
  const indents = body.filter((l) => l.trim()).map((l) => l.search(/\S/));
  const depth = Math.min(...indents);
  return body
    .filter((l) => l.trim() && l.search(/\S/) === depth)
    .map((l) => l.trim().replace(/^- /, '').replace(/:.*$/, ''));
}

export const isCalledOnly = (text) => {
  const triggers = triggersOf(text);
  return triggers.length > 0 && triggers.every((t) => t === 'workflow_call');
};

/** The `workflow_dispatch` inputs a person types text into: string-typed, or with no `type:`. */
export function freeTextDispatchInputs(text) {
  const { body } = onBlock(text);
  const at = body.findIndex((l) => /^\s+workflow_dispatch:/.test(l));
  if (at === -1) return [];
  const eventIndent = body[at].search(/\S/);
  const inputs = [];
  let inputsIndent = -1;
  let nameIndent = -1;
  let current = null;
  for (let i = at + 1; i < body.length; i += 1) {
    const line = body[i];
    if (!line.trim()) continue;
    const indent = line.search(/\S/);
    if (indent <= eventIndent) break;
    if (inputsIndent === -1) {
      if (/^\s+inputs:\s*$/.test(line)) inputsIndent = indent;
      continue;
    }
    if (indent <= inputsIndent) break;
    if (nameIndent === -1) nameIndent = indent;
    if (indent === nameIndent) {
      current = { name: line.trim().replace(/:.*$/, ''), type: 'string' };
      inputs.push(current);
    } else if (current) {
      const t = /^\s+type:\s*['"]?([\w-]+)/.exec(line);
      if (t) current.type = t[1];
    }
  }
  return inputs.filter((input) => input.type === 'string').map((input) => input.name);
}

export function scriptBodyLines(text) {
  const lines = String(text ?? '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(\s*)(- )?(run|script):\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const keyIndent = m[1].length + (m[2] ? 2 : 0);
    if (!/^[|>]/.test(m[4])) {
      out.push({ line: i + 1, text: m[4] });
      continue;
    }
    for (let j = i + 1; j < lines.length; j += 1) {
      const indent = lines[j].search(/\S/);
      if (indent !== -1 && indent <= keyIndent) break;
      out.push({ line: j + 1, text: lines[j] });
      i = j;
    }
  }
  return out;
}

// Fields of an event payload whose text an issue, PR, commit or branch author
// chooses. Ids, SHAs and numbers are absent on purpose: they cannot carry code.
const AUTHORED =
  /github\.(head_ref|event\.(issue|pull_request|comment|review|review_comment|discussion|head_commit|workflow_run)\b[\w.[\]*]*\.(title|body|message|name|email|ref|label|head_branch|display_title))\b/;

export function interpolatedFreeText(text) {
  const names = freeTextDispatchInputs(text).map((n) => n.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'));
  const input = names.length
    ? new RegExp(`(^|[^\\w.])(github\\.event\\.)?inputs\\.(${names.join('|')})(?![\\w-])`)
    : null;
  const found = [];
  for (const { line, text: body } of scriptBodyLines(text)) {
    for (const m of body.matchAll(/\$\{\{\s*(.*?)\s*\}\}/g)) {
      if (AUTHORED.test(m[1]) || input?.test(m[1])) found.push({ line, expression: m[1] });
    }
  }
  return found;
}

function sources() {
  const workflows = readdirSync(WORKFLOW_DIR)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    .sort()
    .map((f) => join(WORKFLOW_DIR, f));
  let actionDirs = [];
  try {
    actionDirs = readdirSync(ACTIONS_DIR).sort();
  } catch {
    // A repository without composite actions is a legitimate state.
  }
  const actions = actionDirs
    .map((dir) => resolveLocalAction('.', join(ACTIONS_DIR, dir)))
    .filter((manifest) => manifest !== null);
  return { workflows, actions };
}

function main() {
  let found;
  try {
    found = sources();
  } catch {
    console.error(`❌ workflow hardening: cannot read ${WORKFLOW_DIR}`);
    process.exit(1);
  }

  const errors = [];
  let usesCount = 0;
  for (const path of [...found.workflows, ...found.actions]) {
    const text = readFileSync(path, 'utf8');
    usesCount += (text.match(/^\s*(?:- )?uses:\s*['"]?[^.\s'"]/gm) ?? []).length;
    for (const hit of unpinnedUses(text)) {
      errors.push(
        `::error file=${path},line=${hit.line}::[W1] ${path}:${hit.line} — \`uses: ${hit.ref}\` is not pinned to a commit. A tag can be moved to other code by whoever owns it, and that code runs with this job's token and secrets. Write the 40-hex commit and keep the version as a trailing comment: \`uses: owner/repo@<sha> # v1.2.3\` (\`gh api repos/<owner>/<repo>/git/ref/tags/<tag>\` names it).`
      );
    }
    for (const hit of interpolatedFreeText(text)) {
      errors.push(
        `::error file=${path},line=${hit.line}::[W3] ${path}:${hit.line} — \`\${{ ${hit.expression} }}\` is substituted into a script body before the shell or node reads it, so whoever supplies the value supplies code. Bind it on the step — \`env:\` then \`NAME: \${{ ${hit.expression} }}\` — and read \`"$NAME"\` in \`run:\` or \`process.env.NAME\` in \`script:\`.`
      );
    }
  }
  for (const path of found.workflows) {
    const text = readFileSync(path, 'utf8');
    if (isCalledOnly(text) || workflowPermissions(text) !== null) continue;
    errors.push(
      `::error file=${path}::[W2] ${path} — no top-level \`permissions:\` block, so every job without its own takes the repository default, which no file records. Add \`permissions:\` with \`contents: read\` at column 0 and give a job that needs more its own block.`
    );
  }

  if (errors.length) {
    for (const e of errors) console.error(e);
    console.error(`\n❌ workflow hardening: ${errors.length} finding(s).`);
    process.exit(1);
  }
  console.log(
    `✅ workflow hardening: ${found.workflows.length} workflow(s) and ${found.actions.length} composite action(s) — ${usesCount} external \`uses:\` pinned to a commit, every event-started workflow declares its permissions, no script body interpolates free text.`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
