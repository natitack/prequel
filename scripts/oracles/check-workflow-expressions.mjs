#!/usr/bin/env node
/**
 * Every `${{ … }}` in a workflow's text must be one GitHub can evaluate (X1-X4 in
 * docs/oracles.md#workflow-expressions). GitHub substitutes them first, so an unparseable one
 * unregisters the whole workflow without an error.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { blockScalars } from './check-workflow-size.mjs';

// Resolved against the working directory, so a test can run this on a throwaway tree.
const WORKFLOW_DIR = '.github/workflows';
const ACTION_DIR = '.github/actions';

function targets() {
  const out = [];
  for (const f of readdirSync(WORKFLOW_DIR).filter((f) => /\.ya?ml$/.test(f))) {
    out.push(join(WORKFLOW_DIR, f));
  }
  let actions;
  try {
    actions = readdirSync(ACTION_DIR, { withFileTypes: true });
  } catch {
    actions = [];
  }
  for (const d of actions.filter((d) => d.isDirectory())) {
    for (const name of ['action.yml', 'action.yaml']) {
      const p = join(ACTION_DIR, d.name, name);
      try {
        readFileSync(p);
        out.push(p);
      } catch {
        /* the other spelling */
      }
    }
  }
  return out;
}

/** Which 1-based lines are string content: a `#` is a comment only outside a block scalar. */
export function scalarLines(text) {
  const inside = new Set();
  for (const s of blockScalars(text)) {
    for (let n = s.startLine; n <= s.endLine; n += 1) inside.add(n);
  }
  return inside;
}

export function checkableLines(text) {
  const inside = scalarLines(text);
  return text
    .split('\n')
    .map((line, i) => ({ line, n: i + 1 }))
    .filter(({ line, n }) => inside.has(n) || !/^\s*#/.test(line));
}

const EMPTY = /\$\{\{\s*\}\}/;

/** X3: `&&` yields an operand, so a falsy middle value makes the `||` branch unreachable. */
const FALSY_AND = /&&\s*(''|""|false|0)\s*\|\|/;

// `secrets` is withheld from composite actions; naming it fails the action to load.
const ACTION_ONLY_ABSENT = /(?<![\w.])(secrets|vars|needs|jobs)\s*(?:\.|\[)/;

const unquoted = (inside) => inside.replace(/'(?:[^']|'')*'/g, "''");

export function expressionProblems(text, { action = false } = {}) {
  const found = [];
  const checkable = checkableLines(text);
  for (const { line, n } of checkable) {
    if (EMPTY.test(line)) found.push({ rule: 'X1', line: n, text: line.trim() });
  }
  // X2 runs over the whole text, since an expression may span lines.
  const joined = checkable.map(({ line }) => line).join('\n');
  const lineOf = (offset) => {
    let n = 0;
    let seen = 0;
    for (const { line, n: real } of checkable) {
      if (seen + line.length >= offset) return real;
      seen += line.length + 1;
      n = real;
    }
    return n;
  };
  for (let i = joined.indexOf('${{'); i !== -1; i = joined.indexOf('${{', i + 3)) {
    const close = joined.indexOf('}}', i + 3);
    const next = joined.indexOf('${{', i + 3);
    // Unclosed, or closed after another `${{` opened: the closing brace is someone else's.
    if (close === -1 || (next !== -1 && close > next)) {
      found.push({ rule: 'X2', line: lineOf(i), text: joined.slice(i, i + 60).split('\n')[0] });
      continue;
    }
    if (FALSY_AND.test(joined.slice(i + 3, close))) {
      found.push({ rule: 'X3', line: lineOf(i), text: joined.slice(i, close + 2).split('\n')[0] });
    }
    const absent = action ? ACTION_ONLY_ABSENT.exec(unquoted(joined.slice(i + 3, close))) : null;
    if (absent) {
      found.push({
        rule: 'X4',
        line: lineOf(i),
        text: joined.slice(i, close + 2).split('\n')[0],
        context: absent[1],
      });
    }
  }
  return found;
}

function main() {
  const files = targets();
  const problems = [];
  for (const path of files) {
    const action = path.startsWith(ACTION_DIR);
    for (const p of expressionProblems(readFileSync(path, 'utf8'), { action })) {
      problems.push({ ...p, path });
    }
  }

  if (problems.length > 0) {
    for (const p of problems) {
      const why =
        p.rule === 'X4'
          ? `a composite action has no \`${p.context}\` context — only github, inputs, strategy, matrix, steps, job, runner and env. GitHub refuses to LOAD the action ("Unrecognized named-value: '${p.context}'"), even when the expression sits in a description, and every workflow that uses it fails. Pass the value in as an input from the calling workflow`
          : p.rule === 'X1'
            ? 'this is an EMPTY expression. GitHub expands `${{ … }}` before anything else, in a `run:` body as much as in an `if:`, and one it cannot parse makes the whole file unregisterable — zero jobs, named by its path, and nothing dispatches'
            : p.rule === 'X2'
              ? 'this `${{` is never closed. GitHub cannot parse the file, and an unparseable workflow does not fail loudly: it stops being a workflow'
              : '`&&` and `||` return an OPERAND here, not a branch — this is not a ternary. A falsy value in the `&&` position can never be the result, because `||` takes over whenever its left side is falsy, so this expression yields its LAST operand on every runner. Put the value that must be reachable in the `&&` position and invert the condition';
      console.log(
        `::error file=${p.path},line=${p.line}::[${p.rule}] ${p.path}:${p.line} — ${why}.\n` +
          `    ${p.text}\n` +
          (p.rule === 'X3' || p.rule === 'X4'
            ? ''
            : `    If this is PROSE about an expression, do not spell one: write "a workflow expression", ` +
              `or move the sentence to a YAML comment outside the block scalar, where the parser drops ` +
              `it before GitHub reads it.`)
      );
    }
    console.log(
      `\n❌ workflow expressions: ${problems.length} problem(s) across ${files.length} file(s).`
    );
    process.exit(1);
  }

  console.log(
    `✅ workflow expressions: ${files.length} file(s) — workflows and composite actions — ` +
      `every \`\${{ … }}\` in expanded text is non-empty, closed, and can produce ` +
      `both of its operands, and no action names a context it cannot read.`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
