#!/usr/bin/env node
/**
 * Fails when a workflow file, or a block scalar in one, passes a size GitHub has been measured
 * to reject. Neither bound is published: each is the largest size seen accepted. The
 * docs/oracles.md#workflow-size section says why they are not one bound.
 */

/**
 * Counts bytes: GitHub rejected a file whose YAML parsed identically, so structure says nothing.
 */

/**
 * No YAML dependency: `docs/devcontainer.md#what-a-9p-mount-costs-a-bare-require` says why.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ACTIONS_DIR, resolveLocalAction } from '../lib/local-actions.mjs';

const DIR = '.github/workflows';

/**
 * The largest workflow file seen accepted. Exported so the headroom test reads it
 * rather than a copy; the 80% policy bound lives there, since a measurement and a policy must
 * not share an exit code.
 */
export const ACCEPTED_FILE_BYTES = 122_650;
const ACCEPTED_SCALAR_BYTES = 18_758;
/**
 * Printed, never failed: a quantity near its bound shows before it arrives.
 */
const NOTICE_FRACTION = 0.9;

const BLOCK_KEY = /^(\s*)(?:- )?([\w.$-]+):\s*[|>][-+]?\d*\s*(?:#.*)?$/;

/**
 * Every block scalar in one workflow, as {key, line, bytes}.
 * Dedented and stripped of trailing blank lines, as the runner receives it.
 */
export function blockScalars(text) {
  const lines = text.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = BLOCK_KEY.exec(lines[i]);
    if (!m) continue;
    const keyIndent = m[1].length + (lines[i].includes('- ') && /^\s*- /.test(lines[i]) ? 2 : 0);
    const body = [];
    let j = i + 1;
    for (; j < lines.length; j += 1) {
      const l = lines[j];
      if (l.trim() === '') {
        body.push('');
        continue;
      }
      if (l.search(/\S/) <= keyIndent) break;
      body.push(l);
    }
    while (body.length && body[body.length - 1] === '') body.pop();
    if (!body.length) continue;
    const strip = Math.min(...body.filter((l) => l !== '').map((l) => l.search(/\S/)));
    const dedented = body.map((l) => (l === '' ? '' : l.slice(strip))).join('\n');
    // `body` and `endLine` exist for `check-workflow-expressions.mjs`, which needs the block's
    // boundaries and would otherwise keep a second copy of this loop.
    out.push({
      key: m[2],
      line: i + 1,
      startLine: i + 2,
      endLine: i + 1 + body.length,
      body: dedented,
      bytes: Buffer.byteLength(dedented, 'utf8') + 1,
    });
    i = j - 1;
  }
  return out;
}

function commentBlocks(text) {
  const lines = text.split('\n');
  const out = [];
  let start = null;
  let bytes = 0;
  let first = '';
  for (let i = 0; i <= lines.length; i += 1) {
    const isComment = i < lines.length && /^\s*#/.test(lines[i]);
    if (isComment) {
      if (start === null) {
        start = i + 1;
        bytes = 0;
        first = lines[i].replace(/^\s*#\s?/, '').trim();
      }
      bytes += Buffer.byteLength(lines[i], 'utf8') + 1;
    } else if (start !== null) {
      out.push({ line: start, bytes, first });
      start = null;
    }
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

function commentShare(text) {
  let c = 0;
  for (const l of text.split('\n')) if (/^\s*#/.test(l)) c += Buffer.byteLength(l, 'utf8') + 1;
  return c;
}

const WHY_EMPIRICAL =
  'GitHub documents 500 KB for a workflow file and no per-step limit at all, so this bound is empirical — the largest value seen accepted, not a published limit. At 129,885 bytes / a 24,443-byte scalar GitHub registered the file under its path instead of its `name:`, ran zero jobs, and turned a workflow_dispatch-only workflow into six 0s `event: push` failures while CI Status Check stayed green.';

const DO_NOT_RAISE =
  'Do not raise the constant without a push that proves a larger file is accepted — `gh run list --workflow <file> --event push` returning no run for the pushed sha. Raising it on a guess re-arms the exact failure it exists to prevent.';

function main() {
  let files;
  try {
    files = readdirSync(DIR)
      .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
      .sort();
  } catch {
    console.error(`❌ workflow size: cannot read ${DIR}`);
    process.exit(1);
  }
  if (files.length === 0) {
    console.error(
      `❌ workflow size: no workflow files under ${DIR} — refusing rather than passing vacuously`
    );
    process.exit(1);
  }

  const errors = [];
  const notices = [];
  let scalarCount = 0;

  for (const f of files) {
    const path = join(DIR, f);
    const text = readFileSync(path, 'utf8');
    const bytes = Buffer.byteLength(text, 'utf8');

    if (bytes > ACCEPTED_FILE_BYTES) {
      const cmt = commentShare(text);
      const top = commentBlocks(text)
        .slice(0, 3)
        .map((b) => `"${b.first.slice(0, 46)}" ${b.bytes} B at :${b.line}`)
        .join('; ');
      errors.push(
        `::error file=${path},line=1::[Z1] ${path} is ${bytes.toLocaleString()} bytes, over ${ACCEPTED_FILE_BYTES.toLocaleString()} by ${(bytes - ACCEPTED_FILE_BYTES).toLocaleString()}.\n` +
          `${WHY_EMPIRICAL}\n` +
          `${cmt.toLocaleString()} bytes of this file (${Math.round((100 * cmt) / bytes)}%) are comments. Move a long argument out of the workflow into the owning workspace README and leave a three-line pointer. Largest comment blocks: ${top}.\n` +
          `${DO_NOT_RAISE}`
      );
    } else if (bytes > ACCEPTED_FILE_BYTES * NOTICE_FRACTION) {
      notices.push(
        `${path} is ${bytes.toLocaleString()} B — ${Math.round((100 * bytes) / ACCEPTED_FILE_BYTES)}% of the largest file size seen accepted, ${(ACCEPTED_FILE_BYTES - bytes).toLocaleString()} B of headroom`
      );
    }

    for (const s of blockScalars(text)) {
      scalarCount += 1;
      if (s.bytes > ACCEPTED_SCALAR_BYTES) {
        errors.push(
          `::error file=${path},line=${s.line}::[Z2] ${path}:${s.line} — the \`${s.key}:\` block scalar is ${s.bytes.toLocaleString()} bytes, over ${ACCEPTED_SCALAR_BYTES.toLocaleString()} by ${(s.bytes - ACCEPTED_SCALAR_BYTES).toLocaleString()}.\n` +
            `${WHY_EMPIRICAL}\n` +
            `Two ways out: move the argument to the owning workspace README and leave a three-line pointer, or extract the body to a module the workflow invokes.\n` +
            `${DO_NOT_RAISE}`
        );
      } else if (s.bytes > ACCEPTED_SCALAR_BYTES * NOTICE_FRACTION) {
        notices.push(
          `${path}:${s.line} \`${s.key}:\` is ${s.bytes.toLocaleString()} B — ${Math.round((100 * s.bytes) / ACCEPTED_SCALAR_BYTES)}% of the largest scalar seen accepted, ${(ACCEPTED_SCALAR_BYTES - s.bytes).toLocaleString()} B of headroom`
        );
      }
    }
  }

  // Z2 covers composite actions and Z1 does not: nothing has measured what GitHub accepts
  // for an action manifest, so the workflow bound must not be applied to one.
  let actionCount = 0;
  let actionDirs = [];
  try {
    actionDirs = readdirSync(ACTIONS_DIR).sort();
  } catch {
    // A repository with no composite actions is valid, so a missing directory is no failure.
  }
  for (const dir of actionDirs) {
    const path = resolveLocalAction('.', join(ACTIONS_DIR, dir));
    if (path === null) continue;
    actionCount += 1;
    for (const s of blockScalars(readFileSync(path, 'utf8'))) {
      scalarCount += 1;
      if (s.bytes > ACCEPTED_SCALAR_BYTES) {
        errors.push(
          `::error file=${path},line=${s.line}::[Z2] ${path}:${s.line} — the \`${s.key}:\` block scalar is ${s.bytes.toLocaleString()} bytes, over ${ACCEPTED_SCALAR_BYTES.toLocaleString()} by ${(s.bytes - ACCEPTED_SCALAR_BYTES).toLocaleString()}.\n` +
            `${WHY_EMPIRICAL}\n` +
            `It is in a composite action rather than a workflow, and the bound is the same one: the scalar reaches the runner identically either way. Extract the body to a module the action invokes.\n` +
            `${DO_NOT_RAISE}`
        );
      } else if (s.bytes > ACCEPTED_SCALAR_BYTES * NOTICE_FRACTION) {
        notices.push(
          `${path}:${s.line} \`${s.key}:\` is ${s.bytes.toLocaleString()} B — ${Math.round((100 * s.bytes) / ACCEPTED_SCALAR_BYTES)}% of the largest scalar seen accepted, ${(ACCEPTED_SCALAR_BYTES - s.bytes).toLocaleString()} B of headroom`
        );
      }
    }
  }

  for (const n of notices) console.log(`   ⚠️  ${n}`);
  if (errors.length) {
    for (const e of errors) console.error(e);
    console.error(
      `\n❌ workflow size: ${errors.length} finding(s) across ${files.length} workflow(s) and ${actionCount} action(s).`
    );
    process.exit(1);
  }
  console.log(
    `✅ workflow size: ${files.length} workflow(s), ${actionCount} composite action(s), ${scalarCount} block scalar(s) — none past a size GitHub was measured to reject.`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
