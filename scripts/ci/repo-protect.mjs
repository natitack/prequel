#!/usr/bin/env node
/**
 * `pnpm run repo:protect`: apply `.github/rulesets/main.json` to the repository `gh` is pointed
 * at. The ruleset is found by its `name`, so a second run updates it in place rather than adding
 * another. A person's command: it changes the repository's settings through `gh api`.
 * docs/CI_CD.md#required-check
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { REPO_ROOT } from '../lib/repo-root.mjs';

const RULESET = join('.github', 'rulesets', 'main.json');

/** The committed ruleset as the API takes it: without `_comment`, which it rejects. */
export function rulesetBody(ruleset) {
  const body = { ...ruleset };
  delete body._comment;
  if (typeof body.name !== 'string' || body.name === '') {
    throw new Error(`${RULESET} has no \`name\`, which is how an existing ruleset is found`);
  }
  return body;
}

/** The request that makes `repo`'s ruleset called `name` match the body. */
export function planRequest(repo, existing, name) {
  const found = existing.find((r) => r.name === name);
  return found
    ? { method: 'PUT', path: `repos/${repo}/rulesets/${found.id}`, id: found.id }
    : { method: 'POST', path: `repos/${repo}/rulesets` };
}

const realGh = (args, input) =>
  execFileSync('gh', args, {
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'inherit'],
  });

export function run({
  gh = realGh,
  root = REPO_ROOT,
  ruleset,
  say = console.log,
  error = console.error,
} = {}) {
  try {
    const body = rulesetBody(ruleset ?? JSON.parse(readFileSync(join(root, RULESET), 'utf8')));
    const repo = gh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).trim();
    const existing = JSON.parse(gh(['api', `repos/${repo}/rulesets`]));
    const { method, path, id } = planRequest(repo, existing, body.name);
    gh(['api', '-X', method, path, '--input', '-'], JSON.stringify(body));
    say(
      method === 'PUT'
        ? `repo:protect: updated ruleset \`${body.name}\` (${id}) on ${repo}`
        : `repo:protect: created ruleset \`${body.name}\` on ${repo}`
    );
    return 0;
  } catch (e) {
    error(`repo:protect: ${e.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = run();
}
