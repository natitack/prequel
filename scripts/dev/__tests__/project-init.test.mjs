import { afterAll, describe, expect, it } from 'vitest';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { REPO_ROOT } from '../../lib/repo-root.mjs';
import { parseInitArgs, planUpdates, replaceWranglerNames, run } from '../project-init.mjs';

const made = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const FIXTURE_FILES = [
  'package.json',
  '.devcontainer/docker-compose.yml',
  '.devcontainer/devcontainer.json',
  'packages/product-manifest/src/account.ts',
  'packages/product-manifest/src/local-host.ts',
  'packages/product-manifest/src/scaffold/ports.ts',
  'scripts/lib/ports.mjs',
  'scripts/dev/cf-login.sh',
  'lab/ui/vite.config.ts',
  'workers/api-gateway-worker/wrangler.toml',
  'workers/notes-worker/wrangler.toml',
  'workers/notes-app-worker/wrangler.toml',
  '.github/workflows/nightly.yml',
  '.github/dependabot.yml',
];

function copyRepoSubset() {
  const dir = mkdtempSync(join(tmpdir(), 'project-init-'));
  made.push(dir);
  for (const rel of FIXTURE_FILES) {
    const dest = join(dir, rel);
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(join(REPO_ROOT, rel), dest);
  }
  return dir;
}

describe('parseInitArgs', () => {
  it('accepts a valid slug, port offset and flags, ignoring pnpm `--`', () => {
    const opts = parseInitArgs(['--', '--slug', 'acme', '--port-offset', '20', '--interview']);
    expect(opts).toMatchObject({
      help: false,
      slug: 'acme',
      portOffset: 20,
      cloudflarePrefix: 'acme',
      interview: true,
      dryRun: false,
    });
  });

  it('clears cloudflarePrefix with --no-cloudflare-prefix and supports --help', () => {
    expect(parseInitArgs(['--slug', 'acme', '--no-cloudflare-prefix']).cloudflarePrefix).toBe('');
    expect(parseInitArgs(['--help'])).toEqual({ help: true });
  });

  it.each([
    [['--slug', 'Bad_Slug'], /lowercase slug/],
    [[], /lowercase slug/],
    [['--slug', 'acme', '--port-offset', 'abc'], /integer/],
    [['--slug', 'acme', '--port-offset', '250'], /between 0 and/],
  ])('rejects invalid args %j', (argv, pattern) => {
    expect(() => parseInitArgs(argv)).toThrow(pattern);
  });
});

describe('replaceWranglerNames', () => {
  it('prefixes worker name, service bindings and D1 database names, and swaps prefixes cleanly', () => {
    const toml =
      'name = "api-gateway-worker"\nservice = "notes-worker"\ndatabase_name = "auth-notes-db"\n';
    const first = replaceWranglerNames(toml, '', 'acme');
    expect(first).toBe(
      'name = "acme-api-gateway-worker"\nservice = "acme-notes-worker"\ndatabase_name = "acme-auth-notes-db"\n'
    );
    expect(replaceWranglerNames(first, 'acme', 'beta')).toBe(
      'name = "beta-api-gateway-worker"\nservice = "beta-notes-worker"\ndatabase_name = "beta-auth-notes-db"\n'
    );
    expect(replaceWranglerNames(first, 'acme', '')).toBe(toml);
  });
});

describe('project:init against real repository files', () => {
  it('rebrands identity, shifts all 3 published ports in lockstep, prefixes Cloudflare resources, and supports --interview', () => {
    const root = copyRepoSubset();
    const logs = [];
    const ran = [];
    const code = run(['--slug', 'acme', '--port-offset', '10', '--interview', '--root', root], {
      say: (line) => logs.push(line),
      exec: (cmd, args) => ran.push([cmd, ...args]),
    });

    expect(code).toBe(0);
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name).toBe('acme');

    const compose = readFileSync(join(root, '.devcontainer/docker-compose.yml'), 'utf8');
    expect(compose).toContain('name: acme');
    expect(compose).toContain('/workspaces/acme');
    expect(compose).not.toContain('/workspaces/prequel');
    expect(compose).toContain('127.0.0.1:1920:1920');
    expect(compose).toContain('127.0.0.1:5208:5208');
    expect(compose).toContain('127.0.0.1:8986:8986');

    const devcontainer = readFileSync(join(root, '.devcontainer/devcontainer.json'), 'utf8');
    expect(devcontainer).toContain('"name": "acme"');
    expect(devcontainer).toContain('/workspaces/acme');
    expect(devcontainer).toContain('"1920":');
    expect(devcontainer).toContain('"5208":');
    expect(devcontainer).toContain('"8986":');

    expect(readFileSync(join(root, 'packages/product-manifest/src/account.ts'), 'utf8')).toContain(
      "export const PROJECT_PREFIX = 'acme';"
    );
    expect(
      readFileSync(join(root, 'packages/product-manifest/src/local-host.ts'), 'utf8')
    ).toContain('export const LOCAL_FRONT_DOOR_PORT = 1920;');
    expect(
      readFileSync(join(root, 'packages/product-manifest/src/scaffold/ports.ts'), 'utf8')
    ).toContain('export const RESERVED_PORTS: readonly number[] = [1920, 5208];');
    expect(readFileSync(join(root, 'scripts/lib/ports.mjs'), 'utf8')).toContain(
      'export const FRONT_DOOR_PORT = 1920;'
    );
    expect(readFileSync(join(root, 'lab/ui/vite.config.ts'), 'utf8')).toContain('port: 5208,');
    expect(readFileSync(join(root, 'scripts/dev/cf-login.sh'), 'utf8')).toContain(
      'CALLBACK_PORT=8986'
    );

    const gw = readFileSync(join(root, 'workers/api-gateway-worker/wrangler.toml'), 'utf8');
    expect(gw).toContain('name = "acme-api-gateway-worker"');
    expect(gw).toContain('service = "acme-notes-worker"');
    expect(gw).toContain('database_name = "acme-auth-notes-db"');

    expect(existsSync(join(root, '.github/workflows/nightly.yml'))).toBe(false);
    expect(existsSync(join(root, '.github/dependabot.yml'))).toBe(false);
    expect(ran.map((r) => r.join(' '))).toEqual([
      'pnpm --filter @workers/product-manifest run build',
      'pnpm run gen:topology',
      'pnpm run gen:public-apps',
      'pnpm run gen:spa-headers',
      'pnpm run gen:app-icons',
    ]);

    // Re-running with the same slug and offset 0 is a no-op.
    const second = planUpdates(root, parseInitArgs(['--slug', 'acme', '--root', root]));
    expect(second.updates.size).toBe(0);
    expect(second.removals).toEqual([]);
  });

  it('--dry-run reports changes without modifying files or running generators', () => {
    const root = copyRepoSubset();
    const before = readFileSync(join(root, 'package.json'), 'utf8');
    const ran = [];
    const logs = [];
    const code = run(
      ['--slug', 'demo', '--port-offset', '5', '--interview', '--dry-run', '--root', root],
      {
        say: (line) => logs.push(line),
        exec: (...a) => ran.push(a),
      }
    );
    expect(code).toBe(0);
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe(before);
    expect(existsSync(join(root, '.github/workflows/nightly.yml'))).toBe(true);
    expect(ran).toEqual([]);
    expect(logs.join('\n')).toContain('would update');
    expect(logs.join('\n')).toContain('would remove');
  });
});
