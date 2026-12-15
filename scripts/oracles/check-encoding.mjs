#!/usr/bin/env node
/**
 * Refuses a tracked text file that tooling reads as binary: a control byte outside tab, LF and CR.
 * Search tools then hide its matching lines and git hides its diff, so a review shows nothing.
 */

// Deterministic and offline. `--changed` scans only this branch's diff: a byte reaches a file
// by being written to it, and CI scans everything, so a byte from main is still caught.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const asJson = process.argv.includes('--json');
// `--changed [base]` scans only this branch's diff; CI runs unscoped, so it is the complete gate.
const changedIdx = process.argv.indexOf('--changed');
const scanChanged = changedIdx !== -1;
const changedBase =
  scanChanged && process.argv[changedIdx + 1] && !process.argv[changedIdx + 1].startsWith('--')
    ? process.argv[changedIdx + 1]
    : 'origin/main';

/** A deny-list, so a new text extension is scanned from the commit that adds it. */
const BINARY_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'ico',
  'webp',
  'avif',
  'bmp',
  'tiff',
  'pdf',
  'zip',
  'gz',
  'tgz',
  'br',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'eot',
  'mp3',
  'mp4',
  'webm',
  'wav',
  'ogg',
  'wasm',
  'db',
  'sqlite',
  'bin',
  'node',
]);

// `\uXXXX` is an escape only in these languages, so the remedy below holds only for them.
const ESCAPE_LANGUAGES = new Set([
  'ts',
  'tsx',
  'mts',
  'cts',
  'js',
  'mjs',
  'cjs',
  'json',
  'jsonc',
  'go',
]);

const TAB = 0x09;
const LF = 0x0a;
const CR = 0x0d;

function isControl(byte) {
  return byte < 0x20 && byte !== TAB && byte !== LF && byte !== CR;
}

function byteName(byte) {
  const names = {
    0x00: 'NUL',
    0x07: 'BEL',
    0x08: 'BS',
    0x0b: 'VT',
    0x0c: 'FF',
    0x1b: 'ESC',
  };
  return names[byte] ?? `0x${byte.toString(16).padStart(2, '0')}`;
}

function remedyFor(byte) {
  const hex = byte.toString(16).padStart(4, '0');
  return `\\u${hex}`;
}

function git(args, stderr = 'inherit') {
  const stdio = ['ignore', 'pipe', stderr];
  return execFileSync('git', args, { cwd: ROOT, stdio, maxBuffer: 64 * 1024 * 1024 })
    .toString('utf8')
    .split('\0')
    .filter((f) => f !== '');
}

function trackedFiles() {
  return git(['ls-files', '-z']);
}

/** The files this branch changed, for the local hook. */
function changedFiles(base) {
  try {
    return git(['diff', '--name-only', '--diff-filter=ACMR', '-z', `${base}...HEAD`], 'ignore');
  } catch {
    // Scan everything rather than nothing: a gate with nothing to scan silently passes. A first
    // push's base, the empty tree, has no history with HEAD and lands here too.
    return trackedFiles();
  }
}

const findings = [];
let scanned = 0;

// The extension comes from the basename, since a dot in a directory is no extension.
// A leading dot is none either, so `.gitignore` cannot be exempted via BINARY_EXTENSIONS.
function extensionOf(path) {
  const base = path.slice(path.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? '' : base.slice(dot + 1).toLowerCase();
}

const candidates = scanChanged ? changedFiles(changedBase) : trackedFiles();

for (const file of candidates) {
  if (BINARY_EXTENSIONS.has(extensionOf(file))) continue;

  const abs = join(ROOT, file);
  // A tracked path with nothing on disk is a submodule or a broken checkout,
  // neither of which this check has an opinion about.
  try {
    if (!statSync(abs).isFile()) continue;
  } catch {
    continue;
  }

  const bytes = readFileSync(abs);
  scanned += 1;

  // Report the first occurrence per (file, byte): one separator is one cause, however many sites.
  const seen = new Set();
  let line = 1;
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i];
    if (byte === LF) {
      line += 1;
      continue;
    }
    if (!isControl(byte) || seen.has(byte)) continue;
    seen.add(byte);
    const total = bytes.reduce((n, b) => (b === byte ? n + 1 : n), 0);
    findings.push({
      file,
      line,
      byte,
      name: byteName(byte),
      remedy: remedyFor(byte),
      escapeApplies: ESCAPE_LANGUAGES.has(extensionOf(file)),
      total,
    });
  }
}

if (asJson) {
  console.log(JSON.stringify({ scanned, findings }, null, 2));
  process.exit(findings.length === 0 ? 0 : 1);
}

if (findings.length === 0) {
  const scope = scanChanged ? `changed vs ${changedBase}` : 'tracked';
  console.log(`✅ encoding: ${scanned} ${scope} text file(s), no control bytes outside tab/LF/CR.`);
  process.exit(0);
}

// Count files, not findings: one file may carry several control bytes.
const affected = new Set(findings.map((f) => f.file));
console.error(`❌ encoding: ${affected.size} file(s) carry a control byte that makes tooling`);
console.error(`   treat them as BINARY. No search tool will show you a matching LINE in it —`);
console.error(`   grep says "binary file matches", and grep -I (what editors and agent search`);
console.error(`   tooling pass) shows nothing at all. git renders it as "Binary files ...`);
console.error(`   differ", so the diff is hidden from every review.\n`);

for (const f of findings) {
  const times = f.total === 1 ? 'once' : `${f.total} times`;
  console.error(`   ${f.file}:${f.line}`);
  console.error(`      contains ${f.name} (${times}) as a RAW BYTE.`);
  // The remedy is per language: a JavaScript escape for a shell script's NUL does not work.
  if (f.escapeApplies) {
    console.error(`      In this file's language, write ${f.remedy} instead — byte-identical.`);
  } else {
    console.error(
      `      This is not a JS/TS/JSON file, so ${f.remedy} is NOT the fix here. Use this`
    );
    console.error(
      `      language's own escape, or ask whether the byte belongs in the file at all.`
    );
  }
}

console.error(`\n   Find the sites with:`);
console.error(`      grep -naP "\\x00" <file>        # -a, because plain grep will not read it`);
console.error(`   If a file is genuinely binary, add its EXTENSION to BINARY_EXTENSIONS in`);
console.error(`   scripts/oracles/check-encoding.mjs — never the file itself.`);
process.exit(1);
