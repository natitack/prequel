/** The gateway's per-realm auth D1 bindings, spliced into wrangler config by `toml-insert.mjs`. */

export const D1_ENVS = ['local', 'staging', 'production'] as const;
export type D1Env = (typeof D1_ENVS)[number];

/** The database name per env: `-dev` for local, so `wrangler d1 execute` misses production. */
export function d1DatabaseName(realm: string, env: D1Env): string {
  const suffix = { local: '-dev', staging: '-staging', production: '' }[env];
  return `auth-${realm}-db${suffix}`;
}

export function d1Header(env: D1Env): string {
  return env === 'local' ? '[[d1_databases]]' : `[[env.${env}.d1_databases]]`;
}

export function d1DatabasesToCreate(realm: string): string[] {
  return D1_ENVS.map((env) => d1DatabaseName(realm, env));
}

export interface D1BlockOptions {
  indent?: string;
}

/** One `[[…d1_databases]]` block, by name: C2 fails a `database_id` or no `migrations_dir`. */
export function d1Block(
  realm: string,
  binding: string,
  env: D1Env,
  options: D1BlockOptions = {}
): string {
  const { indent = '' } = options;
  return [
    `${indent}${d1Header(env)}`,
    `${indent}binding = "${binding}"`,
    `${indent}database_name = "${d1DatabaseName(realm, env)}"`,
    `${indent}migrations_dir = "migrations"`,
  ].join('\n');
}

/** The gateway `Env` line for a product's owner allow-list; presence is checked at deploy time. */
export function envOwnerVarLine(productName: string, ownerVar: string): string {
  return `  /** ${productName} owner allow-list (CSV). */\n  ${ownerVar}?: string;`;
}
