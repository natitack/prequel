import { describe, it, expect } from 'vitest';
import { headingSlugs } from '../check-doc-rot.mjs';

/**
 * D5 must agree with GitHub's slug: each space becomes a hyphen, so `a — b` is `a--b`.
 * Collapsing a run of spaces would pass a link that 404s on GitHub.
 */
describe('headingSlugs', () => {
  const slugs = (md) => [...headingSlugs(md)];

  it('lowercases, drops backticks and punctuation, and hyphenates spaces', () => {
    expect(slugs("### The forge worker's `signOff` field (#1200).")).toEqual([
      'the-forge-workers-signoff-field-1200',
    ]);
  });

  it('keeps one hyphen per space where punctuation between two spaces is dropped', () => {
    expect(slugs('### `max_retries: 0` is not "no retries" — the tool refuses')).toEqual([
      'max_retries-0-is-not-no-retries--the-tool-refuses',
    ]);
    expect(slugs('## `useBreakpoint` — CSS first')).toEqual(['usebreakpoint--css-first']);
  });

  it('keeps a hyphen, an underscore and a letter outside ASCII', () => {
    expect(slugs('## `rm -rf` and AI_DAILY_BUDGET — Überblick')).toEqual([
      'rm--rf-and-ai_daily_budget--überblick',
    ]);
  });

  it('reads the link text of a linked heading, and skips a fenced one', () => {
    expect(slugs('## See [the guide](./g.md) now\n```\n## not a heading\n```')).toEqual([
      'see-the-guide-now',
    ]);
  });
});
