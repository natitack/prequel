/**
 * A lucide glyph's raw `[tag, attrs][]` geometry, read in Node without React.
 * Resolved through react-ui, the design system every app draws glyphs through, so the
 * version cannot differ from the one on screen.
 */

import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const requireFromReactUi = createRequire(join(ROOT, 'packages', 'react-ui', 'package.json'));

/** `HeartPulse` -> `heart-pulse`, matching lucide's file naming. */
export function lucideFileName(pascalName) {
  return pascalName
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

let iconDirCache = null;

function iconDir() {
  if (iconDirCache === null) {
    // The package root's `main` is CJS, so resolve a known icon file instead.
    iconDirCache = dirname(requireFromReactUi.resolve('lucide-react/dist/esm/icons/box.mjs'));
  }
  return iconDirCache;
}

/** Every icon name lucide ships, kebab-case, for near-miss hints. */
export function listIconNames() {
  return readdirSync(iconDir())
    .filter((f) => f.endsWith('.mjs'))
    .map((f) => f.slice(0, -'.mjs'.length));
}

function nearMisses(wanted) {
  const names = listIconNames();
  const scored = names.map((name) => {
    let shared = 0;
    while (shared < name.length && shared < wanted.length && name[shared] === wanted[shared]) {
      shared += 1;
    }
    return { name, shared };
  });
  return scored
    .filter((s) => s.shared >= 3)
    .sort((a, b) => b.shared - a.shared || a.name.localeCompare(b.name))
    .slice(0, 5)
    .map((s) => s.name);
}

// Throws with near-miss names on an unknown glyph, rather than a crash naming a file path.
export async function loadIconNode(pascalName) {
  const file = lucideFileName(pascalName);
  const path = join(iconDir(), `${file}.mjs`);
  let mod;
  try {
    mod = await import(pathToFileURL(path).href);
  } catch (error) {
    const hints = nearMisses(file);
    throw new Error(
      `lucide has no icon "${pascalName}" (looked for ${file}.mjs).` +
        (hints.length > 0 ? ` Did you mean: ${hints.join(', ')}?` : '') +
        `\n  underlying: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }
  const node = mod.__iconData?.node;
  if (!Array.isArray(node) || node.length === 0) {
    throw new Error(
      `lucide-react's ${file}.mjs did not export an __iconData with a non-empty node. The package layout ` +
        'this reads has changed — see scripts/lib/lucide-geometry.mjs.'
    );
  }
  return node;
}
