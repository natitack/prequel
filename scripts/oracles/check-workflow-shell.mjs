#!/usr/bin/env node
/**
 * Flags a `run:` script whose single-quoted argument a character inside it ends early: bash ends
 * the string at the first `'`, with no escape. A comment with an apostrophe is the usual way in.
 */

// `bash -n` exits 0 on such a script: the failure is semantic, so only this rule states it.
import { readFileSync, readdirSync } from 'node:fs';
import { ACTIONS_DIR, resolveLocalAction } from '../lib/local-actions.mjs';
import { join } from 'node:path';

const WORKFLOW_DIR = '.github/workflows';

/** Does this line leave a single quote open at its end? Parity, not a list of commands. */
function opensQuote(line) {
  // A `#` comment line opens nothing: bash does no quote processing inside one.
  // Inside an open region a `#` line is literal text, so the interior scan still reads it.
  if (/^\s*#/.test(line)) return false;
  if (!/'[ \t]*$/.test(line)) return false;
  return (line.match(/'/g) ?? []).length % 2 === 1;
}

const CLOSES = /^\s*'(\s|$)/;

/**
 * Every multi-line `'…'` region as `{ open, close, lines }`; `close` is null if never closed.
 */
export function multilineQuotedRegions(text) {
  const lines = String(text ?? '').split('\n');
  const regions = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!opensQuote(lines[i])) continue;
    const openIndent = lines[i].search(/\S/);
    let closed = false;
    for (let j = i + 1; j < lines.length; j += 1) {
      const indent = lines[j].search(/\S/);
      if (indent !== -1 && indent < openIndent && !CLOSES.test(lines[j])) break;
      if (CLOSES.test(lines[j])) {
        regions.push({ open: i + 1, close: j + 1, lines: lines.slice(i + 1, j) });
        i = j;
        closed = true;
        break;
      }
    }
    if (!closed) regions.push({ open: i + 1, close: null, lines: [] });
  }
  return regions;
}

/** Lines inside a multi-line single-quoted region that hold an apostrophe. */
export function quoteBreaks(text) {
  const found = [];
  for (const region of multilineQuotedRegions(text)) {
    region.lines.forEach((line, offset) => {
      if (line.includes("'")) {
        found.push({ line: region.open + 1 + offset, open: region.open, text: line.trim() });
      }
    });
  }
  return found;
}

/** Every `turbo run` that names no `--concurrency`, as `{ line, text }`. */
export function uncappedTurboRuns(text) {
  const lines = String(text ?? '').split('\n');
  const found = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (/^\s*#/.test(lines[i]) || !/\bturbo\s+run\b/.test(lines[i])) continue;
    let command = lines[i];
    for (let j = i; /\\\s*$/.test(lines[j]) && j + 1 < lines.length; j += 1) {
      command += `\n${lines[j + 1]}`;
    }
    if (!/--concurrency[=\s]/.test(command)) found.push({ line: i + 1, text: lines[i].trim() });
  }
  return found;
}

/** Every `| tee` in a `run:` step that runs without pipefail, as `{ line, text }`. */
export function unfailedTees(text) {
  const lines = String(text ?? '').split('\n');
  const indentOf = (line) => line.search(/\S/);
  const found = [];
  for (let i = 0; i < lines.length; i += 1) {
    const key = /^(\s*(?:- )?)run:\s*(.*)$/.exec(lines[i]);
    if (!key) continue;
    const at = key[1].length;
    const body = /^[|>]/.test(key[2]) ? [] : [{ line: i + 1, text: key[2] }];
    let end = i + 1;
    for (; end < lines.length; end += 1) {
      const indent = indentOf(lines[end]);
      if (indent !== -1 && indent <= at) break;
      body.push({ line: end + 1, text: lines[end] });
    }
    for (; end < lines.length; end += 1) {
      const indent = indentOf(lines[end]);
      if (indent !== -1 && indent < at) break;
    }
    let start = i;
    while (start > 0 && !/^\s*- /.test(lines[start])) start -= 1;
    const step = lines.slice(start, end);
    const shell = step.find((l) => /^\s*(?:- )?shell:/.test(l) && indentOf(l) <= at);
    const code = body.filter((b) => !/^\s*#/.test(b.text));
    if (shell && /:\s*(bash\s*$|.*pipefail)/.test(shell)) continue;
    if (code.some((b) => /\bpipefail\b/.test(b.text))) continue;
    for (const b of code) {
      if (/\|\s*tee\b/.test(b.text)) found.push({ line: b.line, text: b.text.trim() });
    }
  }
  return found;
}

/**
 * Every file with `run:` bodies. Composite actions count too: moving a body does not make it safe.
 */
function shellSources() {
  const out = [];
  for (const f of readdirSync(WORKFLOW_DIR)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    .sort()) {
    out.push(join(WORKFLOW_DIR, f));
  }
  let actionDirs = [];
  try {
    actionDirs = readdirSync(ACTIONS_DIR).sort();
  } catch {
    // no composite actions is a legitimate state
  }
  for (const dir of actionDirs) {
    const manifest = resolveLocalAction('.', join(ACTIONS_DIR, dir));
    if (manifest !== null) out.push(manifest);
  }
  return out;
}

function main() {
  let files;
  try {
    files = shellSources();
  } catch {
    console.error(`❌ workflow shell: cannot read ${WORKFLOW_DIR}`);
    process.exit(1);
  }

  const errors = [];
  let regionCount = 0;

  for (const path of files) {
    const text = readFileSync(path, 'utf8');
    for (const region of multilineQuotedRegions(text)) {
      if (region.close !== null) {
        regionCount += 1;
        continue;
      }
      errors.push(
        `::error file=${path},line=${region.open}::[S1] ${path}:${region.open} — this line opens a single-quoted script that no later line closes, so nothing inspected its contents. Either the closing quote is missing, or it is not on a line of its own and this check cannot pair it; both are reported rather than skipped.`
      );
    }
    for (const hit of quoteBreaks(text)) {
      errors.push(
        `::error file=${path},line=${hit.line}::[S1] ${path}:${hit.line} — this line is inside the single-quoted script opened at :${hit.open}, and it contains an apostrophe:\n` +
          `    ${hit.text}\n` +
          `Inside '…' bash has NO escape: that apostrophe ENDS the script, and every line after it is re-parsed as shell commands. The step will not fail to parse — it will run the wrong thing, write no outputs, and take every job gated on those outputs down with it (run 33468584999).\n` +
          `Rewrite the line without the apostrophe. Prose is usually the culprit and is usually easy: "the guard on \`adjudicate\`" rather than "\`adjudicate\`'s guard", and \`0\` rather than \`'0'\`.`
      );
    }
    for (const hit of uncappedTurboRuns(text)) {
      errors.push(
        `::error file=${path},line=${hit.line}::[S2] ${path}:${hit.line} — this \`turbo run\` names no \`--concurrency\`:\n` +
          `    ${hit.text}\n` +
          `Turbo then runs ten tasks at once, whatever memory the lane has. Add \`--concurrency 2\`, the figure every other call here uses; one SPA build alone holds about 1.5 GiB.`
      );
    }
    for (const hit of unfailedTees(text)) {
      errors.push(
        `::error file=${path},line=${hit.line}::[S3] ${path}:${hit.line} — this pipes into \`tee\` in a step without pipefail:\n` +
          `    ${hit.text}\n` +
          `With no \`shell:\` the step runs under \`bash -e\`, so the pipeline's status is tee's — success — whatever the command before it did. Add \`shell: bash\` to the step, which turns pipefail on.`
      );
    }
  }

  if (errors.length) {
    for (const e of errors) console.error(e);
    console.error(
      `\n❌ workflow shell: ${errors.length} finding(s) across ${files.length} file(s).`
    );
    process.exit(1);
  }
  console.log(
    `✅ workflow shell: ${files.length} file(s) — workflows and composite actions — ${regionCount} multi-line single-quoted script(s), none terminated early by their own contents, every \`turbo run\` names its concurrency, and every \`| tee\` runs under pipefail.`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
