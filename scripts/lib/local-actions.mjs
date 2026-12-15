/** Where the workflows' local composite actions live, and the manifest of one. */

import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** Where a local composite action lives, relative to the repository root. */
export const ACTIONS_DIR = '.github/actions';

/** The repo-relative `action.yml` (or `.yaml`) of the action in `dir`, or null when it has none. */
export function resolveLocalAction(root, dir) {
  for (const name of ['action.yml', 'action.yaml']) {
    const rel = join(dir, name);
    if (existsSync(join(root, rel))) return rel;
  }
  return null;
}
