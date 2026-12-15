/**
 * One TOML scanner for every wrangler.toml, dependency-free: wrangler files use only table headers,
 * table-array headers and scalar lines. Keys it cannot express throw rather than parse half-way.
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ENVS = /** @type {const} */ (['local', 'staging', 'production']);

/**
 * @typedef {'local' | 'staging' | 'production'} EnvName
 * @typedef {{ binding: string, service: string }} ServiceBinding
 * @typedef {object} D1Binding
 * @property {string} binding
 * @property {string | null} databaseName
 * @property {string | null} databaseId
 * @property {string | null} migrationsDir
 * @typedef {{ binding: string, id: string | null, previewId: string | null }} KvBinding
 * @typedef {{ binding: string, bucketName: string | null }} R2Binding
 * @typedef {{ pattern: string, zoneName: string | null }} Route
 *
 * @typedef {object} WorkerConfig
 * @property {string} dir Directory name under `workers/`.
 * @property {string} path Repo-relative path to the worker directory.
 * @property {Record<EnvName, string | null>} names Deployed worker name per env.
 * @property {{ port: number | null, inspectorPort: number | null }} dev
 * @property {Record<EnvName, boolean | null>} workersDev null = absent in that block.
 * @property {Record<EnvName, boolean | null>} previewUrls null = absent in that block.
 * @property {Record<EnvName, string[] | null>} compatibilityFlags null = absent; inheritable.
 * @property {Record<EnvName, ServiceBinding[]>} services
 * @property {Record<EnvName, TailConsumer[]>} tailConsumers
 * @property {Record<EnvName, D1Binding[]>} d1
 * @property {Record<EnvName, KvBinding[]>} kv
 * @property {Record<EnvName, R2Binding[]>} r2
 * @property {Record<EnvName, Route[]>} routes
 * @property {Record<EnvName, boolean>} hasAssets
 * @property {string | null} main The top-level entry script; null for an assets-only worker.
 * @property {Record<EnvName, boolean>} hasEnvBlock Whether that env is declared at all.
 * @property {Record<EnvName, string[] | null>} secretsRequired null = no `[secrets]` table there.
 * @property {Record<EnvName, string[]>} varNames The names `[vars]` sets in that env.
 */

/** Split `env.staging.services` into `['staging', 'services']`; bare names are local. */
function splitHeader(inner) {
  const match = inner.match(/^env\.(staging|production)(?:\.(.+))?$/);
  if (match) return { env: /** @type {EnvName} */ (match[1]), path: match[2] ?? '' };
  return { env: /** @type {EnvName} */ ('local'), path: inner };
}

/** Parse a TOML scalar. Returns undefined for shapes this scanner does not model. */
function parseScalar(raw) {
  const value = raw.replace(/\s+#.*$/, '').trim();
  const quoted = value.match(/^"([^"]*)"$/);
  if (quoted) return quoted[1];
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+$/.test(value)) return Number(value);
  // Single-line arrays only: an unterminated `[` yields `undefined`, never a half-parsed list.
  const array = value.match(/^\[(.*)\]$/);
  if (array) {
    const inner = array[1].trim().replace(/,$/, '').trim();
    if (inner === '') return [];
    const items = inner.split(',').map((s) => s.match(/^\s*"([^"]*)"\s*$/));
    if (items.every((m) => m !== null)) return items.map((m) => m[1]);
  }
  return undefined;
}

/**
 * Flatten a wrangler.toml into `{ env, path, isArray, keys, names }` sections, in file order.
 * `names` holds every key a section sets, even when its value is not modelled.
 */
export function parseToml(text) {
  const sections = [];
  let current = { env: 'local', path: '', isArray: false, keys: {}, names: [] };
  sections.push(current);
  /** @type {{ key: string, parts: string[] } | null} */
  let pending = null;

  const setKey = (key, raw) => {
    current.names.push(key);
    const value = parseScalar(raw);
    if (value !== undefined) current.keys[key] = value;
  };

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    if (pending) {
      const part = line.replace(/\s+#.*$/, '').trim();
      pending.parts.push(part);
      if (part.endsWith(']')) {
        setKey(pending.key, pending.parts.join(' '));
        pending = null;
      }
      continue;
    }

    const arrayHeader = line.match(/^\[\[([^\]]+)\]\]$/);
    const tableHeader = arrayHeader ? null : line.match(/^\[([^\]]+)\]$/);
    if (arrayHeader || tableHeader) {
      const inner = (arrayHeader ?? tableHeader)[1].trim();
      const { env, path } = splitHeader(inner);
      current = { env, path, isArray: Boolean(arrayHeader), keys: {}, names: [] };
      sections.push(current);
      continue;
    }

    const kv = line.match(/^([\w-]+)\s*=\s*(.+)$/);
    if (!kv) continue;
    const value = kv[2].replace(/\s+#.*$/, '').trim();
    if (value.startsWith('[') && !value.endsWith(']')) {
      pending = { key: kv[1], parts: [value] };
      continue;
    }
    setKey(kv[1], kv[2]);
  }
  if (pending) current.names.push(pending.key);

  return sections;
}

const emptyByEnv = (make) => ({ local: make(), staging: make(), production: make() });

/** Read and normalize one worker's wrangler.toml. Throws if it is missing. */
export function readWorkerConfig(dir) {
  const workerPath = join('workers', dir);
  const tomlPath = join(ROOT, workerPath, 'wrangler.toml');
  if (!existsSync(tomlPath)) {
    throw new Error(`wrangler-scan: ${workerPath}/wrangler.toml does not exist`);
  }
  return workerConfigFromText(dir, readFileSync(tomlPath, 'utf8'));
}

/** Normalize `workers/<dir>/wrangler.toml` text, the file-free half of `readWorkerConfig`. */
export function workerConfigFromText(dir, text) {
  const workerPath = join('workers', dir);
  const sections = parseToml(text);

  /** @type {WorkerConfig} */
  const cfg = {
    dir,
    path: workerPath,
    names: { local: null, staging: null, production: null },
    dev: { port: null, inspectorPort: null },
    workersDev: { local: null, staging: null, production: null },
    previewUrls: { local: null, staging: null, production: null },
    compatibilityFlags: { local: null, staging: null, production: null },
    services: emptyByEnv(() => []),
    tailConsumers: emptyByEnv(() => []),
    d1: emptyByEnv(() => []),
    kv: emptyByEnv(() => []),
    r2: emptyByEnv(() => []),
    routes: emptyByEnv(() => []),
    hasAssets: { local: false, staging: false, production: false },
    main: null,
    hasEnvBlock: { local: true, staging: false, production: false },
    secretsRequired: { local: null, staging: null, production: null },
    varNames: emptyByEnv(() => []),
  };

  for (const { env, path, keys, names } of sections) {
    switch (path) {
      case '':
        if (env !== 'local') cfg.hasEnvBlock[env] = true;
        if (typeof keys.name === 'string') cfg.names[env] = keys.name;
        if (env === 'local' && typeof keys.main === 'string') cfg.main = keys.main;
        if (typeof keys.workers_dev === 'boolean') cfg.workersDev[env] = keys.workers_dev;
        // `preview_urls` inherits like `workers_dev`; unset, it still gives a public origin.
        if (typeof keys.preview_urls === 'boolean') cfg.previewUrls[env] = keys.preview_urls;
        // A declared array replaces the top-level one, so `compatibility_flags` is per-env.
        if (Array.isArray(keys.compatibility_flags)) {
          cfg.compatibilityFlags[env] = keys.compatibility_flags;
        }
        break;
      case 'dev':
        // wrangler models [dev] as top-level only — there is no per-env variant.
        if (typeof keys.port === 'number') cfg.dev.port = keys.port;
        if (typeof keys.inspector_port === 'number') cfg.dev.inspectorPort = keys.inspector_port;
        break;
      case 'assets':
        cfg.hasAssets[env] = true;
        break;
      case 'services':
        if (typeof keys.binding === 'string' && typeof keys.service === 'string') {
          cfg.services[env].push({ binding: keys.binding, service: keys.service });
        }
        break;
      // `[[tail_consumers]]` is a deploy-order edge like `[[services]]`, with no `binding` key.
      case 'tail_consumers':
        if (typeof keys.service === 'string') {
          cfg.tailConsumers[env].push({
            service: keys.service,
            environment: typeof keys.environment === 'string' ? keys.environment : null,
          });
        }
        break;
      case 'd1_databases':
        if (typeof keys.binding === 'string') {
          cfg.d1[env].push({
            binding: keys.binding,
            databaseName: typeof keys.database_name === 'string' ? keys.database_name : null,
            databaseId: typeof keys.database_id === 'string' ? keys.database_id : null,
            migrationsDir: typeof keys.migrations_dir === 'string' ? keys.migrations_dir : null,
          });
        }
        break;
      case 'kv_namespaces':
        if (typeof keys.binding === 'string') {
          cfg.kv[env].push({
            binding: keys.binding,
            id: typeof keys.id === 'string' ? keys.id : null,
            previewId: typeof keys.preview_id === 'string' ? keys.preview_id : null,
          });
        }
        break;
      case 'r2_buckets':
        if (typeof keys.binding === 'string') {
          cfg.r2[env].push({
            binding: keys.binding,
            bucketName: typeof keys.bucket_name === 'string' ? keys.bucket_name : null,
            ...(typeof keys.preview_bucket_name === 'string' && {
              previewBucketName: keys.preview_bucket_name,
            }),
          });
        }
        break;
      case 'routes':
        if (typeof keys.pattern === 'string') {
          cfg.routes[env].push({
            pattern: keys.pattern,
            zoneName: typeof keys.zone_name === 'string' ? keys.zone_name : null,
          });
        }
        break;
      case 'vars':
        cfg.varNames[env].push(...names);
        break;
      // An unreadable `[secrets] required` throws rather than reading as an empty list.
      case 'secrets':
        if (names.includes('required') && !Array.isArray(keys.required)) {
          throw new Error(
            `wrangler-scan: ${workerPath}/wrangler.toml [${env === 'local' ? '' : `env.${env}.`}secrets] required is not an array of quoted strings`
          );
        }
        cfg.secretsRequired[env] = Array.isArray(keys.required) ? keys.required : [];
        break;
      default:
        break;
    }
  }

  // A named env block inherits nothing: an absent `name` deploys under the top-level name.
  for (const env of ENVS) {
    if (env !== 'local' && cfg.hasEnvBlock[env] && !cfg.names[env]) {
      cfg.names[env] = cfg.names.local;
    }
  }

  return cfg;
}

/** Every directory under `workers/` that has a wrangler.toml, sorted. */
export function listWorkerDirs() {
  return readdirSync(join(ROOT, 'workers'), { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(ROOT, 'workers', e.name, 'wrangler.toml')))
    .map((e) => e.name)
    .sort();
}

/** `{ dir: WorkerConfig }` for every worker, in sorted dir order. */
export function readAllWorkerConfigs() {
  /** @type {Record<string, WorkerConfig>} */
  const all = {};
  for (const dir of listWorkerDirs()) all[dir] = readWorkerConfig(dir);
  return all;
}

/** Only a worker that hosts assets serves a public origin; the rest are internal. */
export function isSpaHost(cfg) {
  return cfg.hasAssets.local || cfg.hasAssets.production;
}

/** Names differ from directories and vary per env, so every declared name maps. */
export function nameToDir(configs = readAllWorkerConfigs()) {
  /** @type {Map<string, string>} */
  const map = new Map();
  for (const cfg of Object.values(configs)) {
    for (const env of ENVS) {
      if (cfg.names[env]) map.set(cfg.names[env], cfg.dir);
    }
  }
  return map;
}

/**
 * `{ dir: Set<dir> }`: the workers each depends on at deploy time, across all envs.
 * `[[tail_consumers]]` is a deploy-order edge like a binding, but a self-edge is fatal for it:
 * a self-tail feeds its own trace events back into itself.
 */
export function serviceGraph(configs = readAllWorkerConfigs()) {
  const names = nameToDir(configs);
  /** @type {Record<string, Set<string>>} */
  const graph = {};
  for (const cfg of Object.values(configs)) {
    const deps = new Set();
    for (const env of ENVS) {
      for (const { service } of cfg.services[env]) {
        const dep = names.get(service);
        if (dep && dep !== cfg.dir) deps.add(dep);
      }
      for (const { service } of cfg.tailConsumers[env]) {
        const dep = names.get(service);
        if (dep === cfg.dir) {
          throw new Error(
            `wrangler-scan: ${cfg.dir} lists itself as a tail_consumer ` +
              `(service = "${service}", env ${env}). A worker tailing itself feeds its own ` +
              `trace events back into itself and never settles.`
          );
        }
        if (dep) deps.add(dep);
      }
    }
    graph[cfg.dir] = deps;
  }
  return graph;
}

/**
 * Deploy order: every worker appears after the workers it binds, or Cloudflare rejects the upload
 * with error 10143. Kahn's algorithm, with alphabetical tie-breaking so output is stable.
 */
export function topoOrder(configs = readAllWorkerConfigs()) {
  const graph = serviceGraph(configs);
  const remaining = new Set(Object.keys(graph));
  const order = [];

  while (remaining.size > 0) {
    const ready = [...remaining]
      .filter((dir) => [...graph[dir]].every((dep) => !remaining.has(dep)))
      .sort();
    if (ready.length === 0) {
      throw new Error(
        `wrangler-scan: service-binding cycle among [${[...remaining].sort().join(', ')}]`
      );
    }
    for (const dir of ready) {
      order.push(dir);
      remaining.delete(dir);
    }
  }

  return order;
}
