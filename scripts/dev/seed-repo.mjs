import { cpSync } from 'node:fs';

/**
 * Copies the scripts/ directory tree into destDir, excluding the
 * top-level `coverage/` and `node_modules/` entries.
 *
 * @param {string} scriptsDir - the scripts/ directory to copy into destDir
 * @param {string} destDir    - destination directory
 */
export function copyScriptsTree(scriptsDir, destDir) {
  cpSync(scriptsDir, destDir, {
    recursive: true,
    filter: (src) => {
      // Match top-level components exactly — `coverage-foo.mjs` survives.
      const top = src.slice(scriptsDir.length + 1).split('/')[0];
      return top !== 'coverage' && top !== 'node_modules';
    },
  });
}
