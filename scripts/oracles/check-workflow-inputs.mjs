#!/usr/bin/env node

/**
 * A reusable-workflow call whose inputs do not line up. GitHub validates the call graph first,
 * so a bad input is a `startup_failure` with no jobs and no log, and CI stays green.
 * W1: each `inputs.X` a workflow references is declared. W2: each `with:` key is the callee's.
 * W3: each required input without a default is passed by every caller.
 */

/** Comments are blanked before the scan: a prose mention of `inputs.X` is not a reference. */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = '.github/workflows';
const asJson = process.argv.includes('--json');

const problems = [];
const fail = (file, line, message, fix) => problems.push({ file, line, message, fix });

/** Blanks comments, keeping line numbers. A `#` inside quotes is not a comment. */
function stripComments(text) {
  return text
    .split('\n')
    .map((line) => {
      let qc = null;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (qc) {
          if (ch === qc && line[i - 1] !== '\\') qc = null;
        } else if (ch === '"' || ch === "'") {
          qc = ch;
        } else if (ch === '#') {
          // `#` starts a comment only at a line start or after whitespace: `foo#bar` is a value.
          if (i === 0 || /\s/.test(line[i - 1])) return line.slice(0, i).trimEnd();
        }
      }
      return line;
    })
    .join('\n');
}

const indentOf = (line) => line.length - line.trimStart().length;

/** The input names a `workflow_call` trigger declares, found by indentation under `inputs:`. */
function declaredInputs(lines) {
  let wcIndent = null;
  let inputsIndent = null;
  const declared = new Map();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const ind = indentOf(line);

    if (wcIndent === null) {
      if (/^\s*workflow_call:\s*$/.test(line)) wcIndent = ind;
      continue;
    }
    // Left the workflow_call block entirely.
    if (ind <= wcIndent && line.trim() !== '') {
      if (inputsIndent !== null) break;
      if (!/^\s*workflow_call:\s*$/.test(line)) {
        wcIndent = null;
        continue;
      }
    }
    if (inputsIndent === null) {
      if (/^\s*inputs:\s*$/.test(line) && ind > wcIndent) inputsIndent = ind;
      continue;
    }
    if (ind <= inputsIndent) break;

    // A direct child of `inputs:` is an input name.
    const m = line.match(/^\s*([A-Za-z0-9_-]+):\s*$/);
    if (m && ind === inputsIndent + 2) {
      declared.set(m[1], { line: i + 1, required: false, hasDefault: false, indent: ind });
    } else if (declared.size > 0 && ind > inputsIndent + 2) {
      const last = [...declared.values()].at(-1);
      if (/^\s*required:\s*true\s*$/.test(line)) last.required = true;
      if (/^\s*default:/.test(line)) last.hasDefault = true;
    }
  }
  return wcIndent === null && inputsIndent === null ? null : declared;
}

/** Every `inputs.X` / `inputs['X']` reference, with its line number. */
function referencedInputs(text) {
  const refs = new Map();
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    for (const m of lines[i].matchAll(/inputs\.([A-Za-z0-9_-]+)/g)) {
      if (!refs.has(m[1])) refs.set(m[1], i + 1);
    }
    for (const m of lines[i].matchAll(/inputs\[['"]([A-Za-z0-9_-]+)['"]\]/g)) {
      if (!refs.has(m[1])) refs.set(m[1], i + 1);
    }
  }
  return refs;
}

/** Every local reusable-workflow call and the `with:` keys that follow it, by indentation. */
function callSites(lines) {
  const calls = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*uses:\s*(\.\/\.github\/workflows\/[A-Za-z0-9._-]+)\s*$/);
    if (!m) continue;
    const usesIndent = indentOf(lines[i]);
    const call = { callee: m[1].replace(/^\.\//, ''), line: i + 1, keys: new Map() };
    // Scan forward for a sibling `with:` and take its direct children.
    let withIndent = null;
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (!l.trim()) continue;
      const ind = indentOf(l);
      if (withIndent === null) {
        if (ind < usesIndent) break;
        if (ind === usesIndent && /^\s*with:\s*$/.test(l)) {
          withIndent = ind;
          continue;
        }
        if (ind === usesIndent) continue; // another sibling key (secrets:, needs:, if:)
        if (ind < usesIndent) break;
        continue;
      }
      if (ind <= withIndent) break;
      const km = l.match(/^\s*([A-Za-z0-9_-]+):/);
      if (km && ind === withIndent + 2) call.keys.set(km[1], j + 1);
    }
    calls.push(call);
  }
  return calls;
}

const files = readdirSync(join(ROOT, DIR))
  .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
  .sort();

const parsed = new Map();
for (const f of files) {
  const rel = `${DIR}/${f}`;
  const raw = readFileSync(join(ROOT, rel), 'utf8');
  const text = stripComments(raw);
  const lines = text.split('\n');
  parsed.set(rel, { text, lines, declared: declaredInputs(lines) });
}

if (parsed.size === 0) {
  console.error('check-workflow-inputs: no workflows found — the directory moved.');
  process.exit(2);
}

for (const [rel, w] of parsed) {
  if (w.declared === null) continue; // not a reusable workflow
  for (const [name, line] of referencedInputs(w.text)) {
    if (!w.declared.has(name)) {
      fail(
        rel,
        line,
        `references \`inputs.${name}\` but its \`workflow_call\` block does not declare it — ` +
          `GitHub rejects the whole call graph, so every CALLER reports startup_failure with zero jobs`,
        `declare \`${name}\` under \`on.workflow_call.inputs\` in ${rel}`
      );
    }
  }
}

let callCount = 0;
for (const [rel, w] of parsed) {
  for (const call of callSites(w.lines)) {
    const callee = parsed.get(call.callee);
    if (!callee) {
      fail(rel, call.line, `calls \`${call.callee}\`, which does not exist`, 'fix the path');
      continue;
    }
    if (callee.declared === null) {
      fail(
        rel,
        call.line,
        `calls \`${call.callee}\`, which has no \`workflow_call\` trigger — it cannot be called`,
        `add \`on.workflow_call\` to ${call.callee}`
      );
      continue;
    }
    callCount++;

    for (const [key, line] of call.keys) {
      if (!callee.declared.has(key)) {
        fail(
          rel,
          line,
          `passes \`${key}\` to \`${call.callee}\`, which does not declare it`,
          `declare it in ${call.callee}, or drop it here`
        );
      }
    }

    for (const [name, d] of callee.declared) {
      if (d.required && !d.hasDefault && !call.keys.has(name)) {
        fail(
          rel,
          call.line,
          `does not pass \`${name}\` to \`${call.callee}\`, which declares it \`required: true\` ` +
            `with no default`,
          `pass \`${name}:\` in this call's \`with:\` block, or give it a default in ${call.callee}`
        );
      }
    }
  }
}

if (asJson) {
  console.log(JSON.stringify({ problems, callCount }, null, 2));
  process.exit(problems.length > 0 ? 1 : 0);
}

if (problems.length > 0) {
  for (const p of problems) {
    console.error(`::error file=${p.file},line=${p.line}::${p.message}`);
    console.error(`        ${p.fix}\n`);
  }
  console.error(
    `❌ ${problems.length} reusable-workflow input problem(s). Each one makes the CALLER fail at ` +
      `startup with no jobs and no log, while CI Status Check stays green.`
  );
  process.exit(1);
}

const reusable = [...parsed.values()].filter((w) => w.declared !== null).length;
console.log(
  `✅ reusable-workflow inputs wired: ${reusable} callable workflow(s), ${callCount} call site(s) — ` +
    `every reference declared, every \`with:\` key known, every required input passed.`
);
