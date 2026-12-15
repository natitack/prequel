import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../../lib/repo-root.mjs';
import { planRequest, rulesetBody, run } from '../repo-protect.mjs';

const RULESET = { _comment: ['why'], name: 'main', target: 'branch', rules: [] };

/** A `gh` that answers from a table keyed by its argv, and records every call. */
function fakeGh(answers) {
  const calls = [];
  const gh = (args, input) => {
    calls.push({ args, input });
    const key = args.join(' ');
    const hit = Object.entries(answers).find(([prefix]) => key.startsWith(prefix));
    if (!hit) throw new Error(`unexpected gh ${key}`);
    return hit[1];
  };
  return { gh, calls };
}

describe('rulesetBody', () => {
  it('drops the comment key, which the API rejects, and keeps the rest', () => {
    expect(rulesetBody(RULESET)).toEqual({ name: 'main', target: 'branch', rules: [] });
  });

  it('refuses a ruleset with no name, since the name is how an existing one is found', () => {
    expect(() => rulesetBody({ rules: [] })).toThrow(/name/);
  });
});

describe('planRequest', () => {
  it('creates the ruleset when the repository has none of that name', () => {
    expect(planRequest('o/r', [{ id: 1, name: 'other' }], 'main')).toEqual({
      method: 'POST',
      path: 'repos/o/r/rulesets',
    });
  });

  it('updates the ruleset of that name in place', () => {
    expect(planRequest('o/r', [{ id: 7, name: 'main' }], 'main')).toEqual({
      method: 'PUT',
      path: 'repos/o/r/rulesets/7',
      id: 7,
    });
  });
});

describe('pnpm run repo:protect', () => {
  it('puts the committed body to the existing ruleset and says which', () => {
    const { gh, calls } = fakeGh({
      'repo view': 'o/r\n',
      'api repos/o/r/rulesets': JSON.stringify([{ id: 7, name: 'main' }]),
      'api -X PUT': '{}',
    });
    const out = [];
    const code = run({ gh, ruleset: RULESET, say: (l) => out.push(l) });
    expect(code).toBe(0);
    const put = calls.find((c) => c.args.includes('PUT'));
    expect(put.args).toEqual(['api', '-X', 'PUT', 'repos/o/r/rulesets/7', '--input', '-']);
    expect(JSON.parse(put.input)).toEqual({ name: 'main', target: 'branch', rules: [] });
    expect(out.join('\n')).toMatch(/updated ruleset `main` \(7\) on o\/r/);
  });

  it('creates it on a repository that has no rulesets', () => {
    const { gh, calls } = fakeGh({
      'repo view': 'o/r',
      'api repos/o/r/rulesets': '[]',
      'api -X POST': '{}',
    });
    const out = [];
    expect(run({ gh, ruleset: RULESET, say: (l) => out.push(l) })).toBe(0);
    expect(calls.at(-1).args.slice(0, 4)).toEqual(['api', '-X', 'POST', 'repos/o/r/rulesets']);
    expect(out.join('\n')).toMatch(/created ruleset `main` on o\/r/);
  });

  it('exits 1 and names the cause when gh fails, for example on a plan without rulesets', () => {
    const gh = () => {
      throw new Error('HTTP 403: Upgrade to GitHub Pro');
    };
    const errors = [];
    expect(run({ gh, ruleset: RULESET, say: () => {}, error: (l) => errors.push(l) })).toBe(1);
    expect(errors.join('\n')).toMatch(/repo:protect: HTTP 403/);
  });

  it('reads the committed ruleset by default, which has a name', () => {
    const { gh } = fakeGh({
      'repo view': 'o/r',
      'api repos/o/r/rulesets': '[]',
      'api -X POST': '{}',
    });
    const out = [];
    expect(run({ gh, root: REPO_ROOT, say: (l) => out.push(l) })).toBe(0);
    expect(out.join('\n')).toMatch(/created ruleset `/);
  });
});
