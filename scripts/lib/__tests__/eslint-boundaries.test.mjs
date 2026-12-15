import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const eslint = new ESLint({ cwd: ROOT });

/** The rule ids ESLint reports for `code`, linted as if it were `file`. */
async function rulesFor(file, code) {
  const [result] = await eslint.lintText(code, { filePath: `${ROOT}${file}` });
  return result.messages.map((m) => m.ruleId);
}

const FROM_SCRIPTS =
  "import { REPO_ROOT } from '../../../scripts/lib/repo-root.mjs';\nexport { REPO_ROOT };\n";

// The first lint builds the type-aware program, which v8 coverage slows past the suite's 30 s.
describe('shipped code and the tooling workspace', { timeout: 90_000 }, () => {
  it.each(['workers/notes-worker/src/index.ts', 'packages/shared/src/index.ts'])(
    'refuses an import of scripts/ from %s',
    async (file) => {
      expect(await rulesFor(file, FROM_SCRIPTS)).toContain('no-restricted-imports');
    }
  );

  it('lets the same file import a workspace package by name', async () => {
    const code = "import { PRODUCTS } from '@workers/product-manifest';\nexport { PRODUCTS };\n";
    expect(await rulesFor('workers/notes-worker/src/index.ts', code)).not.toContain(
      'no-restricted-imports'
    );
  });

  it('leaves a test free to reach scripts/', async () => {
    expect(await rulesFor('workers/notes-worker/test/index.test.ts', FROM_SCRIPTS)).not.toContain(
      'no-restricted-imports'
    );
  });
});
