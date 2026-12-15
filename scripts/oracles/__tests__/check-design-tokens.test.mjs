/**
 * check-design-tokens.mjs's T4 — a colour utility naming a colour tokens.css
 * does not declare — on class strings, and the whole oracle on the committed
 * tree. Each form has a case that must fail and the nearest case that must not.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';
import {
  declaredSiblings,
  deriveColourNames,
  deriveStylesheetClasses,
  runChecks,
  undeclaredColourUtilities,
} from '../check-design-tokens.mjs';

const ORACLE = join(REPO_ROOT, 'scripts', 'oracles', 'check-design-tokens.mjs');
const TOKENS = readFileSync(
  join(REPO_ROOT, 'packages', 'react-ui', 'src', 'styles', 'tokens.css'),
  'utf8'
);
const APP_CSS = readFileSync(
  join(REPO_ROOT, 'packages', 'react-ui', 'src', 'styles', 'app.css'),
  'utf8'
);

const colours = deriveColourNames(TOKENS);
const stylesheetClasses = deriveStylesheetClasses(APP_CSS);

/** The flagged classes in a class string, variants included. */
const flagged = (classes) =>
  undeclaredColourUtilities(`<div className="${classes}" />`, colours, stylesheetClasses).map(
    (hit) => `${hit.variants}${hit.cls}`
  );

describe('deriveColourNames', () => {
  it('reads roles, bridges and scale steps out of @theme', () => {
    for (const name of [
      'surface-page',
      'border-interactive',
      'neutral-12',
      'primary-11',
      'secondary-9',
      'muted-foreground',
      'chart-1-contrast',
    ]) {
      expect(colours.has(name), name).toBe(true);
    }
  });

  it('holds only what a utility is generated from', () => {
    const css = ':root {\n  --color-rootonly: red;\n}\n@theme {\n  --color-real: blue;\n}\n';
    expect([...deriveColourNames(css)]).toEqual(['real']);
  });

  it('refuses a stylesheet with no colour to derive from', () => {
    expect(() => deriveColourNames('@theme {\n  --radius-control: 3px;\n}\n')).toThrow(/T4/);
  });
});

describe('deriveStylesheetClasses', () => {
  it('finds hand-written classes and @utility names', () => {
    const found = deriveStylesheetClasses(
      '.text-display {\n}\n@media (min-width: 1px) {\n  .text-heading { }\n}\n@utility text-tiny {\n}\n'
    );
    expect([...found].sort()).toEqual(['text-display', 'text-heading', 'text-tiny']);
  });
});

describe('T4: undeclared colour names', () => {
  it.each([
    ['text-fg-default', 'fg-default'],
    ['text-fg-muted', 'fg-muted'],
    ['border-default', 'default'],
    ['bg-canvas', 'canvas'],
    ['bg-border-subtle', 'border-subtle'],
    ['border-border-default', 'border-default'],
    ['border-border-subtle', 'border-subtle'],
    ['text-success-11', 'success-11'],
    ['bg-surface-warning', 'surface-warning'],
    ['bg-secondary-4', 'secondary-4'],
    ['text-info-foreground', 'info-foreground'],
    ['ring-offset-canvas', 'canvas'],
    ['border-t-subtle', 'subtle'],
    ['divide-x-fg-muted', 'fg-muted'],
    ['from-brand', 'brand'],
  ])('flags %s', (cls, name) => {
    const hits = undeclaredColourUtilities(`'${cls}'`, colours, stylesheetClasses);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ cls, name, variants: '' });
  });

  it('keeps the variant prefix and reads past an opacity modifier', () => {
    expect(
      flagged(
        'focus:bg-surface-raised hover:text-fg-default md:hover:bg-canvas/50 ' +
          'data-[state=open]:border-default group-hover/row:text-fg-muted !bg-canvas'
      )
    ).toEqual([
      'focus:bg-surface-raised',
      'hover:text-fg-default',
      'md:hover:bg-canvas',
      'data-[state=open]:border-default',
      'group-hover/row:text-fg-muted',
      'bg-canvas',
    ]);
  });

  it('passes every declared colour, under every prefix and side', () => {
    expect(
      flagged(
        'text-neutral-12 bg-surface-page border-border-interactive border-t-border-structural ' +
          'ring-primary-8 ring-offset-surface-page divide-border-structural fill-primary-9 ' +
          'stroke-neutral-11 outline-primary-8 decoration-destructive-9 from-primary-3 ' +
          'via-surface-page to-secondary-9 text-muted-foreground bg-chart-1-3 bg-primary-9/20 ' +
          'hover:bg-surface-control data-[highlighted]:bg-primary-3'
      )
    ).toEqual([]);
  });

  it('passes the colours Tailwind always has', () => {
    expect(
      flagged('bg-transparent text-current fill-current text-inherit bg-white bg-black/50')
    ).toEqual([]);
    expect(flagged('to-transparent border-transparent')).toEqual([]);
  });

  it('passes utilities that share a prefix and are not colours', () => {
    expect(
      flagged(
        'text-sm text-xs text-base text-lg text-2xl text-center text-left text-right text-wrap ' +
          'text-balance text-ellipsis text-[0.6875rem] text-(--my-size) ' +
          'border border-2 border-b border-b-0 border-l-4 border-x border-e border-dashed ' +
          'border-collapse border-spacing-2 border-[3px] ' +
          'bg-clip-text bg-clip-content bg-cover bg-center bg-no-repeat bg-linear-to-r ' +
          'bg-linear-45 bg-none bg-[url(/x.png)] ' +
          'ring ring-2 ring-inset ring-offset-2 ring-offset ' +
          'outline outline-none outline-hidden outline-2 outline-offset-2 ' +
          'divide-y divide-x-2 divide-y-reverse divide-dashed ' +
          'decoration-2 decoration-wavy decoration-from-font fill-none stroke-2 stroke-none ' +
          'from-10% via-none to-90%'
      )
    ).toEqual([]);
  });

  it('passes a class a stylesheet defines by hand', () => {
    expect(flagged('text-display text-heading text-subheading')).toEqual([]);
    expect(undeclaredColourUtilities("'text-heading'", colours)).toHaveLength(1);
  });

  it("leaves Tailwind's stock palette to the other rules: it exists", () => {
    expect(flagged('bg-red-500 text-slate-50 border-zinc-950')).toEqual([]);
    expect(flagged('text-neutral-13')).toEqual(['text-neutral-13']);
  });

  it('does not read CSS, attributes, interpolations or object keys as classes', () => {
    const source = [
      '.panel { border-bottom: 1px solid; text-decoration: none; border-radius: 6px }',
      "'transition-[color,background-color,border-color,box-shadow]'",
      '<path stroke-width="2" text-anchor="middle" />',
      '`text-${tone}-11 bg-primary-${step}`',
      "{ 'bg-color': [{ bg: COLOURS }], 'text-color': [{ text: COLOURS }] }",
      "const ROLES = ['surface-page', 'border-structural', 'border-interactive'];",
    ].join('\n');
    expect(undeclaredColourUtilities(source, colours, stylesheetClasses)).toEqual([]);
  });

  it('reports where the class starts', () => {
    const source = "const a = 1;\nconst b = 'p-2 hover:bg-canvas';\n";
    const [hit] = undeclaredColourUtilities(source, colours);
    expect(source.slice(hit.index)).toMatch(/^hover:bg-canvas/);
  });

  it('names the declared members of the family a name reaches for', () => {
    expect(declaredSiblings('surface-raised', colours)).toEqual([
      'surface-page',
      'surface-chrome',
      'surface-control',
    ]);
    expect(declaredSiblings('border-subtle', colours)).toEqual([
      'border-structural',
      'border-interactive',
    ]);
    expect(declaredSiblings('fg-default', colours)).toEqual([]);
  });
});

describe('the committed tree', () => {
  it('has no T4 finding in any scope', () => {
    expect(runChecks({ only: 'T4' })).toEqual([]);
  });

  it('passes the whole oracle through the separator pnpm forwards, and --only accepts T4', () => {
    const all = spawnSync('node', [ORACLE, '--', '--json'], { encoding: 'utf8' });
    expect(JSON.parse(all.stdout)).toEqual({ findings: [], stale: [] });
    expect(all.status).toBe(0);

    const only = spawnSync('node', [ORACLE, '--only', 'T4'], { encoding: 'utf8' });
    expect(only.stdout).toMatch(/clean \(T4 only\)/);
    expect(only.status).toBe(0);
  });
});
