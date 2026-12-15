/**
 * A control that shrinks below 44px at a breakpoint keeps its touch size under `pointer-coarse`,
 * so a touch tablet past `md` gets the same targets as a phone. docs/RESPONSIVE.md#touch-targets
 */

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC = path.join(process.cwd(), 'src');

const SIZE = String.raw`(min-h|min-w|h|w|size)-(\d+(?:\.\d+)?|px|\[[^\]\s]+\])`;
const BREAKPOINT_SIZE = new RegExp(String.raw`(?:^|\s)(?:sm|md|lg|xl|2xl):${SIZE}(?=\s|$)`, 'g');
const COARSE_SIZE = new RegExp(String.raw`(?:^|\s)pointer-coarse:${SIZE}(?=\s|$)`, 'g');
const PLAIN_SIZE = new RegExp(String.raw`(?:^|\s)${SIZE}(?=\s|$)`, 'g');

/** Class strings that shrink at a breakpoint and are not tap targets, by file and token. */
const NOT_TARGETS: Record<string, Record<string, string>> = {
  'settings/SettingRow.tsx': {
    'sm:min-w-0': 'the inline layout lets its label column shrink; nothing in it is pressed',
  },
};

type Axis = 'h' | 'w';

function axes(property: string): Axis[] {
  if (property === 'size') return ['h', 'w'];
  return property.endsWith('h') ? ['h'] : ['w'];
}

/** Spacing steps, or `undefined` for an arbitrary value, which may be any size. */
function steps(value: string): number | undefined {
  if (value === 'px') return 0.25;
  return value.startsWith('[') ? undefined : Number(value);
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

/** Every string literal and template chunk in a file, so comments are never read as classes. */
function literals(file: string): { text: string; line: number }[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true
  );
  const found: { text: string; line: number }[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      found.push({ text: node.text, line });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Whether the string's `pointer-coarse:` sizes restore `axis` to 44px or to its plain size. */
function floored(text: string, axis: Axis): boolean {
  const plain = new Set([...text.matchAll(PLAIN_SIZE)].map(([token]) => token.trim()));
  return [...text.matchAll(COARSE_SIZE)].some(([, property = '', value = '']) => {
    if (!axes(property).includes(axis)) return false;
    const size = steps(value);
    return (size !== undefined && size >= 11) || plain.has(`${property}-${value}`);
  });
}

interface Shrink {
  file: string;
  line: number;
  token: string;
}

function shrinks(): { unfloored: Shrink[]; allowed: Shrink[] } {
  const unfloored: Shrink[] = [];
  const allowed: Shrink[] = [];
  for (const full of sourceFiles(SRC)) {
    const file = path.relative(SRC, full).split(path.sep).join('/');
    for (const { text, line } of literals(full)) {
      for (const [match, property = '', value = ''] of text.matchAll(BREAKPOINT_SIZE)) {
        const size = steps(value);
        if (size !== undefined && size >= 11) continue;
        const token = match.trim();
        const shrink = { file, line, token };
        if (NOT_TARGETS[file]?.[token] !== undefined) allowed.push(shrink);
        else if (!axes(property).every((axis) => floored(text, axis))) unfloored.push(shrink);
      }
    }
  }
  return { unfloored, allowed };
}

describe('touch floor', () => {
  const { unfloored, allowed } = shrinks();

  it('gives every breakpoint shrink below 44px a pointer-coarse size on the same axis', () => {
    expect(unfloored.map(({ file, line, token }) => `${file}:${line} ${token}`)).toEqual([]);
  });

  it('lists only non-targets that still shrink', () => {
    const listed = Object.entries(NOT_TARGETS).flatMap(([file, tokens]) =>
      Object.keys(tokens).map((token) => `${file} ${token}`)
    );
    const seen = new Set(allowed.map(({ file, token }) => `${file} ${token}`));
    expect(listed.filter((entry) => !seen.has(entry))).toEqual([]);
  });

  it('accepts a coarse size of 44px or more, or the plain size it restores', () => {
    expect(floored('min-h-11 md:min-h-8 pointer-coarse:min-h-11', 'h')).toBe(true);
    expect(floored('min-h-8 md:min-h-7 pointer-coarse:min-h-8', 'h')).toBe(true);
    expect(floored('min-h-11 md:min-h-8 pointer-coarse:min-h-8', 'h')).toBe(false);
    expect(floored('min-w-11 md:min-w-0 pointer-coarse:min-h-11', 'w')).toBe(false);
    expect(floored('size-11 md:size-8 pointer-coarse:size-11', 'w')).toBe(true);
  });
});
