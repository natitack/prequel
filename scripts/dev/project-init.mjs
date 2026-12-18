#!/usr/bin/env node
/**
 * `pnpm run project:init -- --slug <name> [--port-offset <n>] [--interview] [--dry-run]`:
 * rebrand a repo spawned from prequel so its devcontainer, published host ports, and Cloudflare
 * workers/D1 databases do not collide with prequel or sibling projects.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { REPO_ROOT } from '../lib/repo-root.mjs';

const SLUG = /^[a-z][a-z0-9-]*$/;
export const MAX_PORT_OFFSET = 200;
const INTERVIEW_FILES = ['.github/workflows/nightly.yml', '.github/dependabot.yml'];
const REGEN_SCRIPTS = ['gen:topology', 'gen:public-apps', 'gen:spa-headers', 'gen:app-icons'];

export function parseInitArgs(argv) {
  const cleaned = argv.filter((a) => a !== '--');
  const { values } = parseArgs({
    args: cleaned,
    options: {
      slug: { type: 'string' },
      'port-offset': { type: 'string', default: '0' },
      'no-cloudflare-prefix': { type: 'boolean', default: false },
      interview: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      'no-regen': { type: 'boolean', default: false },
      root: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
    strict: true,
  });
  if (values.help) return { help: true };
  if (!values.slug || !SLUG.test(values.slug)) {
    throw new Error('--slug must be a lowercase slug (/^[a-z][a-z0-9-]*$/), e.g. --slug acme');
  }
  if (!/^\d+$/.test(values['port-offset'])) {
    throw new Error(`--port-offset must be an integer 0..${MAX_PORT_OFFSET}`);
  }
  const portOffset = Number(values['port-offset']);
  if (portOffset < 0 || portOffset > MAX_PORT_OFFSET) {
    throw new Error(`--port-offset must be between 0 and ${MAX_PORT_OFFSET}, got ${portOffset}`);
  }
  return {
    help: false,
    slug: values.slug,
    portOffset,
    cloudflarePrefix: values['no-cloudflare-prefix'] ? '' : values.slug,
    interview: values.interview,
    dryRun: values['dry-run'],
    regen: !values['no-regen'],
    root: values.root ?? REPO_ROOT,
  };
}

function stripPrefix(value, prefix) {
  const norm = prefix ? `${prefix.replace(/-+$/, '')}-` : '';
  return norm && value.startsWith(norm) ? value.slice(norm.length) : value;
}

function applyPrefix(value, oldPrefix, newPrefix) {
  const base = stripPrefix(value, oldPrefix);
  return newPrefix ? `${newPrefix}-${base}` : base;
}

export function readCurrentState(root) {
  const compose = readFileSync(join(root, '.devcontainer/docker-compose.yml'), 'utf8');
  const ports = readFileSync(join(root, 'scripts/lib/ports.mjs'), 'utf8');
  const cfLogin = readFileSync(join(root, 'scripts/dev/cf-login.sh'), 'utf8');
  const account = readFileSync(join(root, 'packages/product-manifest/src/account.ts'), 'utf8');
  const composeName = /^name:\s*(\S+)/m.exec(compose)?.[1];
  const frontDoor = Number(/^export const FRONT_DOOR_PORT = (\d+);/m.exec(ports)?.[1]);
  const designLab = Number(/^export const DESIGN_LAB_PORT = (\d+);/m.exec(ports)?.[1]);
  const callback = Number(/^CALLBACK_PORT=(\d+)/m.exec(cfLogin)?.[1]);
  const projectPrefix = /^export const PROJECT_PREFIX = '([^']*)';/m.exec(account)?.[1];
  if (!composeName || !frontDoor || !designLab || !callback || projectPrefix === undefined) {
    throw new Error('could not read current project identity or ports from repository files');
  }
  return {
    composeName,
    projectPrefix,
    ports: { frontDoor, designLab, callback },
  };
}

export function replaceWranglerNames(text, oldPrefix, newPrefix) {
  return text.replace(
    /^(\s*(?:name|service|database_name)\s*=\s*")([^"]+)(")/gm,
    (_m, pre, val, post) => `${pre}${applyPrefix(val, oldPrefix, newPrefix)}${post}`
  );
}

export function planUpdates(root, opts) {
  const cur = readCurrentState(root);
  const nextPorts = {
    frontDoor: cur.ports.frontDoor + opts.portOffset,
    designLab: cur.ports.designLab + opts.portOffset,
    callback: cur.ports.callback + opts.portOffset,
  };
  const updates = new Map();
  const read = (rel) => readFileSync(join(root, rel), 'utf8');
  const stage = (rel, next) => {
    if (next !== read(rel)) updates.set(rel, next);
  };

  stage(
    'package.json',
    read('package.json').replace(/^(\s*"name":\s*")[^"]+(")/m, `$1${opts.slug}$2`)
  );

  let compose = read('.devcontainer/docker-compose.yml')
    .replace(/^name:\s*\S+/m, `name: ${opts.slug}`)
    .replaceAll(`/workspaces/${cur.composeName}`, `/workspaces/${opts.slug}`);
  for (const key of ['frontDoor', 'designLab', 'callback']) {
    compose = compose.replaceAll(
      `127.0.0.1:${cur.ports[key]}:${cur.ports[key]}`,
      `127.0.0.1:${nextPorts[key]}:${nextPorts[key]}`
    );
  }
  stage('.devcontainer/docker-compose.yml', compose);

  let devcontainer = read('.devcontainer/devcontainer.json')
    .replace(/^(\s*"name":\s*")[^"]+(")/m, `$1${opts.slug}$2`)
    .replaceAll(`/workspaces/${cur.composeName}`, `/workspaces/${opts.slug}`);
  for (const key of ['frontDoor', 'designLab', 'callback']) {
    devcontainer = devcontainer.replace(
      new RegExp(`^(\\s*)"${cur.ports[key]}":`, 'm'),
      `$1"${nextPorts[key]}":`
    );
  }
  stage('.devcontainer/devcontainer.json', devcontainer);

  stage(
    'packages/product-manifest/src/account.ts',
    read('packages/product-manifest/src/account.ts').replace(
      /(export const PROJECT_PREFIX = ')[^']*(';)/,
      `$1${opts.cloudflarePrefix}$2`
    )
  );

  const workersDir = join(root, 'workers');
  for (const entry of readdirSync(workersDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const rel = `workers/${entry.name}/wrangler.toml`;
    if (existsSync(join(root, rel))) {
      stage(rel, replaceWranglerNames(read(rel), cur.projectPrefix, opts.cloudflarePrefix));
    }
  }

  if (opts.portOffset !== 0) {
    stage(
      'scripts/lib/ports.mjs',
      read('scripts/lib/ports.mjs')
        .replace(
          /^export const FRONT_DOOR_PORT = \d+;/m,
          `export const FRONT_DOOR_PORT = ${nextPorts.frontDoor};`
        )
        .replace(
          /^export const DESIGN_LAB_PORT = \d+;/m,
          `export const DESIGN_LAB_PORT = ${nextPorts.designLab};`
        )
    );
    stage(
      'packages/product-manifest/src/local-host.ts',
      read('packages/product-manifest/src/local-host.ts').replace(
        /^export const LOCAL_FRONT_DOOR_PORT = \d+;/m,
        `export const LOCAL_FRONT_DOOR_PORT = ${nextPorts.frontDoor};`
      )
    );
    stage(
      'packages/product-manifest/src/scaffold/ports.ts',
      read('packages/product-manifest/src/scaffold/ports.ts').replace(
        /^export const RESERVED_PORTS: readonly number\[] = \[[^\]]+\];/m,
        `export const RESERVED_PORTS: readonly number[] = [${nextPorts.frontDoor}, ${nextPorts.designLab}];`
      )
    );
    stage(
      'lab/ui/vite.config.ts',
      read('lab/ui/vite.config.ts').replace(/^(\s*port:\s*)\d+,/m, `$1${nextPorts.designLab},`)
    );
    stage(
      'scripts/dev/cf-login.sh',
      read('scripts/dev/cf-login.sh').replace(
        /^CALLBACK_PORT=\d+/m,
        `CALLBACK_PORT=${nextPorts.callback}`
      )
    );
  }

  const removals = opts.interview
    ? INTERVIEW_FILES.filter((rel) => existsSync(join(root, rel)))
    : [];

  return { updates, removals, ports: nextPorts, previous: cur };
}

export function run(argv = process.argv.slice(2), { say = console.log, exec = execFileSync } = {}) {
  const opts = parseInitArgs(argv);
  if (opts.help) {
    say(
      'usage: pnpm run project:init -- --slug <name> [--port-offset <0..200>] [--no-cloudflare-prefix] [--interview] [--dry-run]'
    );
    return 0;
  }

  const { updates, removals, ports } = planUpdates(opts.root, opts);
  const verb = opts.dryRun ? 'would update' : 'updated';

  for (const [rel, content] of updates) {
    if (!opts.dryRun) writeFileSync(join(opts.root, rel), content);
    say(`  ${verb}  ${rel}`);
  }
  for (const rel of removals) {
    if (!opts.dryRun) rmSync(join(opts.root, rel), { force: true });
    say(`  ${opts.dryRun ? 'would remove' : 'removed'}  ${rel}`);
  }

  if (!opts.dryRun && opts.regen && updates.size > 0) {
    exec('pnpm', ['--filter', '@workers/product-manifest', 'run', 'build'], {
      cwd: opts.root,
      stdio: 'inherit',
    });
    for (const script of REGEN_SCRIPTS) {
      exec('pnpm', ['run', script], { cwd: opts.root, stdio: 'inherit' });
    }
  }

  say(
    `\nproject:init ${opts.dryRun ? '(dry-run) ' : ''}ready for "${opts.slug}" ` +
      `(front-door :${ports.frontDoor}, lab :${ports.designLab}, cf-login :${ports.callback}, ` +
      `cf-prefix: ${opts.cloudflarePrefix || '(none)'}).`
  );
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = run();
  } catch (err) {
    console.error(`project:init: ${err.message}`);
    process.exitCode = 2;
  }
}
