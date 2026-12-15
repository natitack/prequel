#!/usr/bin/env node

/**
 * Generates `config/public-apps.json`: every public surface for the smoke test and deploy wait.
 * Prefer the `pnpm gen:public-apps` wrapper, which builds the manifest dist first.
 */

import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
// Imports the built dist by relative path: `@workers/product-manifest` is not a root dependency.
import { publicSurfaces } from '../../packages/product-manifest/dist/index.js';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'public-apps.json');

/** Every product, as the deploy wait and the smoke test probe it. */
function derivePublicApps() {
  return publicSurfaces().map((surface) => ({
    id: surface.id,
    name: surface.name,
    worker: surface.worker,
    urls: { production: surface.apex.production, staging: surface.apex.staging },
    healthPath: surface.healthPath,
    maintenanceKey: surface.maintenanceKey,
  }));
}

const serialized = `${JSON.stringify(derivePublicApps(), null, 2)}\n`;

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(OUT, 'utf8');
  } catch {}
  if (current !== serialized) {
    console.error(
      'config/public-apps.json is out of sync with the product manifest.\n' +
        'A product was added or changed without regenerating the smoke-test list.\n' +
        'Fix: run `pnpm gen:public-apps` and commit config/public-apps.json.'
    );
    process.exit(1);
  }
  console.log('public-apps.json is in sync with the product manifest.');
} else {
  writeFileSync(OUT, serialized);
  console.log(`Wrote ${OUT} (${derivePublicApps().length} apps).`);
}
