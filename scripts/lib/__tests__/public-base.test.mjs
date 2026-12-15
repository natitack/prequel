import { describe, expect, it } from 'vitest';
import { PUBLIC_BASE_VAR, parsePublicBase, previewBase, publicHostname } from '../public-base.mjs';
import * as manifest from '../../../packages/product-manifest/src/local-host.ts';

/**
 * A stack's public base is validated in two places that cannot share a module: the workers
 * (`@workers/product-manifest`) and the scripts. One table holds them to the same answer.
 */

const RULES = [
  ['scripts/lib/public-base.mjs', parsePublicBase, PUBLIC_BASE_VAR],
  ['packages/product-manifest', manifest.parsePublicBase, manifest.PUBLIC_BASE_VAR],
];

const ACCEPTED = ['--pr-12.example.dev', '--demo.example.dev', '--a1.preview.example-zone.dev'];
const REFUSED = [
  'example.dev',
  '.example.dev',
  '*.example.dev',
  '-pr-12.example.dev',
  '---pr-12.example.dev',
  '--pr--12.example.dev',
  '--pr-12-.example.dev',
  '--pr-12',
  '--pr-12.dev',
  '--pr-12.example.dev.',
  '--pr-12.example.dev:443',
  '--pr-12.example.dev/',
  'https://--pr-12.example.dev',
  '--PR-12.example.dev',
  ' --pr-12.example.dev',
  '--pr-12.example.dev\n',
  '--pr_12.example.dev',
  '--pr-12.example.localhost',
  'notes--pr-12.example.dev',
];

describe.each(RULES)('parsePublicBase in %s', (_where, parse, variable) => {
  it('reads the same variable', () => {
    expect(variable).toBe('STACK_PUBLIC_BASE');
  });

  it('reads an absent or empty value as no base', () => {
    expect(parse(undefined)).toBeNull();
    expect(parse('')).toBeNull();
  });

  it.each(ACCEPTED)('accepts %j', (raw) => {
    expect(parse(raw)).toBe(raw);
  });

  it.each(REFUSED)('refuses %j, naming the variable', (raw) => {
    expect(() => parse(raw)).toThrow(/STACK_PUBLIC_BASE/);
  });
});

describe('previewBase / publicHostname', () => {
  it('builds the base one preview stack shares, and a product host on it', () => {
    const base = previewBase('pr-12', 'example.dev');
    expect(base).toBe('--pr-12.example.dev');
    expect(publicHostname('notes', base)).toBe('notes--pr-12.example.dev');
  });

  it('refuses a stack or a zone that makes no base', () => {
    expect(() => previewBase('pr--12', 'example.dev')).toThrow(/STACK_PUBLIC_BASE/);
    expect(() => previewBase('pr-12', 'localhost')).toThrow(/STACK_PUBLIC_BASE/);
  });
});
