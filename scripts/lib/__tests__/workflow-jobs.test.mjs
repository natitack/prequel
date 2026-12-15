import { describe, expect, it } from 'vitest';
import { jobNamePattern } from '../workflow-jobs.mjs';

describe('jobNamePattern — the API job names a declared `name:` stands for', () => {
  it('matches a literal name, and no longer name that merely contains its words', () => {
    const rx = jobNamePattern('Report a red main');
    expect(rx.test('Report a red main')).toBe(true);
    // Two jobs' names once read as one, and the budget ledger refused to guess between them.
    expect(rx.test('Report a red staging deploy on main')).toBe(false);
  });

  it('lets an expression stand for any text, and escapes what a regex would read', () => {
    const rx = jobNamePattern('Deploy ${{ matrix.worker }} (staging)');
    expect(rx.test('Deploy api-gateway-worker (staging)')).toBe(true);
    expect(rx.test('Deploy  (staging)')).toBe(false);
    expect(jobNamePattern('a.b').test('axb')).toBe(false);
  });
});
