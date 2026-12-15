#!/usr/bin/env node
/**
 * `pnpm run deploy:ci`: arm `.github/workflows/deploy.yml`, which deploys every push to `main`
 * once the repository holds `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Run it after one
 * `pnpm run deploy` has set the owner allowlist. The token goes into `gh secret set`'s own hidden
 * prompt, so it never passes through this process, a shell history or an argument list.
 */
import { execFileSync } from 'node:child_process';
import { resolveAccount } from './deploy.mjs';

/** Cloudflare's token page, prefilled with what `pnpm run deploy` uses and nothing more. */
export function tokenTemplateUrl() {
  const permissions = [
    { key: 'workers_scripts', type: 'edit' },
    { key: 'd1', type: 'edit' },
    { key: 'workers_kv_storage', type: 'edit' },
    { key: 'account_settings', type: 'read' },
  ];
  const params = new URLSearchParams({
    permissionGroupKeys: JSON.stringify(permissions),
    name: 'prequel deploy',
    accountId: '*',
    zoneId: 'all',
  });
  return `https://dash.cloudflare.com/profile/api-tokens?${params}`;
}

async function main() {
  try {
    execFileSync('gh', ['auth', 'status'], { stdio: 'ignore' });
  } catch {
    throw new Error('not logged in to GitHub: run `gh auth login`, then try again');
  }
  const { accountId } = await resolveAccount();

  console.log(
    'Create an API token with these permissions, then paste it at the prompt below:\n' +
      `  ${tokenTemplateUrl()}\n`
  );
  execFileSync('gh', ['secret', 'set', 'CLOUDFLARE_API_TOKEN'], { stdio: 'inherit' });
  execFileSync('gh', ['secret', 'set', 'CLOUDFLARE_ACCOUNT_ID', '--body', accountId], {
    stdio: 'inherit',
  });
  console.log(
    '\nArmed: the next push to main deploys. Disarm with `gh secret delete CLOUDFLARE_API_TOKEN`.'
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(`\ndeploy:ci: ${err.message}`);
    process.exit(1);
  });
}
