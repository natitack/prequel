/**
 * Product-wiring C24: each worker's `[secrets] required` against what must be in it. Pure, so the
 * oracle hands in the configs and names, and prints the findings. Rules: docs/oracles.md.
 */

import { ENVS } from './wrangler-scan.mjs';

const DEPLOYED = ENVS.filter((env) => env !== 'local');

/**
 * @param {Record<string, import('./wrangler-scan.mjs').WorkerConfig>} configs
 * @typedef {Iterable<string>} Names
 * @param {{ gatewayDir: string, gatewayNeeds: Names }} opts
 * @returns {{ file: string, message: string, fix: string }[]}
 */
export function secretsRequiredFindings(configs, { gatewayDir, gatewayNeeds }) {
  const findings = [];
  const toml = (dir) => `workers/${dir}/wrangler.toml`;
  const block = (env) => (env === 'local' ? '[secrets]' : `[env.${env}.secrets]`);

  const gateway = configs[gatewayDir];
  // A name `[vars]` sets is bound as surely as a required secret, and may not be both.
  const gatewayHas = new Set([
    ...(gateway?.secretsRequired.local ?? []),
    ...(gateway?.varNames.local ?? []),
  ]);
  const missing = [...new Set(gatewayNeeds)].filter((name) => !gatewayHas.has(name)).sort();
  if (missing.length > 0) {
    findings.push({
      file: toml(gatewayDir),
      message: `[secrets] required lacks ${missing.join(', ')} — the manifest requires each on the gateway, and a name in neither [vars] nor [secrets] required is never bound`,
      fix: `add ${missing.map((n) => `"${n}"`).join(', ')} to [secrets] required`,
    });
  }

  for (const cfg of Object.values(configs)) {
    for (const env of DEPLOYED) {
      if (!cfg.hasEnvBlock[env]) continue;
      const required = cfg.secretsRequired[env];
      if (required === null && cfg.secretsRequired.local !== null) {
        findings.push({
          file: toml(cfg.dir),
          message: `declares [secrets] but not ${block(env)} — [secrets] is not inherited, so wrangler warns on every ${env} command`,
          fix: `add\n${block(env)}\nrequired = []`,
        });
      } else if (required !== null && required.length > 0) {
        findings.push({
          file: toml(cfg.dir),
          message: `${block(env)} requires ${required.join(', ')} — wrangler deploy then refuses unless each is already set remotely, and the deploy sets secrets after the upload`,
          fix: `set ${block(env)} required = []`,
        });
      }
    }

    for (const env of ENVS) {
      const vars = new Set(cfg.varNames[env]);
      const both = (cfg.secretsRequired[env] ?? []).filter((name) => vars.has(name));
      if (both.length > 0) {
        findings.push({
          file: toml(cfg.dir),
          message: `${block(env)} requires ${both.join(', ')}, which its [vars] also sets — wrangler rejects a name bound twice`,
          fix: `remove ${both.join(', ')} from ${block(env)} required, or from [vars]`,
        });
      }
    }
  }

  return findings;
}
