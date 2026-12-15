import { describe, it, expect } from 'vitest';
import { deadExclusions, excludedDocFilter } from '../doc-exclusions.mjs';

const LEDGER = {
  excludedTrees: [{ glob: 'workers/*/content/**', why: 'a static site’s posts and pages' }],
};

describe('excludedDocFilter', () => {
  const isExcluded = excludedDocFilter(LEDGER);

  it('excludes every file under a site worker’s content/, at any depth', () => {
    expect(isExcluded('workers/example-site-worker/content/index.md')).toBe(true);
    expect(isExcluded('workers/example-site-worker/content/posts/2026-09-28-a.md')).toBe(true);
    expect(isExcluded('workers/example-site-worker/content/posts/a/index.md')).toBe(true);
  });

  it('keeps the rest of the tree, the site’s own README included', () => {
    expect(isExcluded('workers/example-site-worker/README.md')).toBe(false);
    expect(isExcluded('workers/content/README.md')).toBe(false);
    expect(isExcluded('docs/content/notes.md')).toBe(false);
    expect(isExcluded('packages/site-kit/test/fixtures/site/content/index.md')).toBe(false);
  });

  it('excludes nothing when the ledger names no tree', () => {
    expect(excludedDocFilter({})('workers/a-worker/content/x.md')).toBe(false);
  });
});

describe('deadExclusions', () => {
  it('names an entry that matches no tracked markdown file', () => {
    const tracked = ['workers/example-site-worker/README.md', 'docs/README.md'];
    expect(deadExclusions(LEDGER, tracked)).toEqual([LEDGER.excludedTrees[0]]);
  });

  it('is empty while every entry still excludes something', () => {
    const tracked = ['workers/example-site-worker/content/posts/a.md'];
    expect(deadExclusions(LEDGER, tracked)).toEqual([]);
  });
});
