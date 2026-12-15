#!/usr/bin/env node
/**
 * `pnpm run maintenance -- <product-id|--all> <on|off|status> [--env <name>]`: a product's
 * kill-switch in `CONTROL_KV`, through the manifest's `maintenanceCommand`. `--all` is accepted
 * only with `status`, since flipping every product at once is never intended.
 */
import { spawnSync } from 'node:child_process';
import { delimiter, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The built dist, by relative path: the package is not a root dependency.
import {
  PRODUCT_IDS,
  isEnvName,
  isMaintenanceAction,
  maintenanceCommand,
} from '../../packages/product-manifest/dist/index.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const USAGE = 'usage: pnpm run maintenance -- <product-id|--all> <on|off|status> [--env <name>]';

/** `{ products, action, env }` from the command line; throws with the usage on anything else. */
export function parseArgs(argv, productIds = PRODUCT_IDS) {
  const args = argv.filter((arg) => arg !== '--');
  let env = 'production';
  const at = args.indexOf('--env');
  if (at >= 0) {
    env = args[at + 1];
    args.splice(at, 2);
    if (!isEnvName(env ?? ''))
      throw new Error(`--env must be local, staging or production\n${USAGE}`);
  }
  const [target, action, ...rest] = args;
  if (!target || !action || rest.length > 0 || !isMaintenanceAction(action)) {
    throw new Error(USAGE);
  }
  if (target === '--all') {
    if (action !== 'status') throw new Error(`--all is accepted only with status\n${USAGE}`);
    return { products: [...productIds], action, env };
  }
  if (!productIds.includes(target)) {
    throw new Error(`no product \`${target}\`; the products are: ${productIds.join(', ')}`);
  }
  return { products: [target], action, env };
}

/** `on` when `kv key get` printed `true`, else `off`: an absent key is off. */
export const stateOf = (stdout) =>
  String(stdout).trim().split('\n').at(-1) === 'true' ? 'on' : 'off';

/**
 * Runs each product's command and returns the lines to print and the exit code.
 * @param {{ products: string[], action: string, env: string }} parsed
 * @param {(argv: string[]) => { status: number | null, stdout: string }} run
 */
export function runMaintenance({ products, action, env }, run) {
  const lines = [];
  let code = 0;
  for (const product of products) {
    const result = run(maintenanceCommand(product, action, env));
    if (result.status !== 0) {
      lines.push(`✗ ${product} (${env}): wrangler exited ${result.status}`);
      code = 1;
    } else if (action === 'status') {
      lines.push(`${product.padEnd(24)} ${env.padEnd(10)} ${stateOf(result.stdout)}`);
    } else {
      lines.push(`✓ ${product} (${env}): maintenance ${action}`);
    }
  }
  return { code, lines };
}

function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`maintenance: ${err.message}`);
    return 2;
  }
  const { code, lines } = runMaintenance(parsed, ([command, ...args]) => {
    // The repository's own wrangler, also when this runs outside `pnpm run`.
    const PATH = [join(ROOT, 'node_modules', '.bin'), process.env.PATH].join(delimiter);
    const ran = spawnSync(command, args, {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, PATH },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    if (ran.error) console.error(`maintenance: ${ran.error.message}`);
    return { status: ran.status, stdout: ran.stdout ?? '' };
  });
  console.log(lines.join('\n'));
  return code;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();
