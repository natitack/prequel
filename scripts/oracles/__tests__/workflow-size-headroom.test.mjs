/**
 * Fails a workflow at 80% of the measured ceiling, before GitHub stops registering it. Why the
 * bound lives here and not in `check-workflow-size.mjs`: docs/oracles.md#workflow-size.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ACCEPTED_FILE_BYTES } from '../check-workflow-size.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const WORKFLOWS = join(ROOT, '.github/workflows');

/**
 * Read with `readdirSync`, not a glob: a glob is a list, and a file can fall off one.
 */
const workflowFiles = () =>
  readdirSync(WORKFLOWS)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    .sort();

const TARGET = 0.8;

describe('the size headroom every workflow keeps', () => {
  const files = workflowFiles();

  it('enumerates the whole directory, and names the file a glob dropped', () => {
    // `ci.yml` is named explicitly, so narrowing the glob to a prefix fails here.
    expect(files.length).toBeGreaterThan(1);
    expect(files).toContain('ci.yml');
  });

  it.each(workflowFiles())('%s is under 80%% of the accepted ceiling', (file) => {
    const bytes = readFileSync(join(WORKFLOWS, file)).length;
    expect(
      bytes,
      `${file} is ${bytes} bytes, ${((bytes / ACCEPTED_FILE_BYTES) * 100).toFixed(1)}% of the ` +
        `largest file GitHub has been observed to accept. Move a comment block to docs/ and ` +
        `leave a pointer, or split the workflow — do not raise the ceiling.`
    ).toBeLessThanOrEqual(ACCEPTED_FILE_BYTES * TARGET);
  });
});
