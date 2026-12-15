/** Operator commands derived from the manifest: each product's maintenance kill-switch. */

import { getProduct } from './registry.js';
import { ENV_NAMES, type EnvName } from './schema.js';

export type MaintenanceAction = 'on' | 'off' | 'status';

export const MAINTENANCE_ACTIONS: readonly MaintenanceAction[] = ['on', 'off', 'status'];

/** The kill-switch lives in the control-plane KV namespace that every worker reads. */
const KV_BINDING = 'CONTROL_KV';
const GATEWAY_CONFIG = 'workers/api-gateway-worker/wrangler.toml';

export function isMaintenanceAction(value: string): value is MaintenanceAction {
  return (MAINTENANCE_ACTIONS as readonly string[]).includes(value);
}

export function isEnvName(value: string): value is EnvName {
  return (ENV_NAMES as readonly string[]).includes(value);
}

export function maintenanceCommand(
  productId: string,
  action: MaintenanceAction,
  environment: EnvName = 'production'
): string[] {
  const key = getProduct(productId).maintenanceFlagKey;
  const verb = action === 'on' ? 'put' : action === 'off' ? 'delete' : 'get';
  const value = action === 'on' ? ['true'] : [];

  return [
    'wrangler',
    'kv',
    'key',
    verb,
    key,
    ...value,
    '--binding',
    KV_BINDING,
    '--config',
    GATEWAY_CONFIG,
    // Local is the config's top level and miniflare's on-disk KV; the others are named envs.
    ...(environment === 'local' ? ['--local'] : ['--env', environment, '--remote']),
  ];
}
