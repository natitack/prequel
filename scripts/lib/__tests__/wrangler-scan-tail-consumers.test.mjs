/**
 * `[[tail_consumers]]` edges, from synthetic input only: a real file would pass over an empty
 * list. Fixtures go through a `node:fs` mock, not under `workers/`, since suites run in parallel.
 */
import { describe, expect, it, vi } from 'vitest';

const FIXTURE = 'workers/zz-tail-consumers-fixture/wrangler.toml';
const TOML = `name = "zz-fixture"

[env.staging]
name = "zz-fixture-staging"

[[env.staging.tail_consumers]]
service = "logs-worker-staging"
environment = "staging"
`;

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal();
  const isFixture = (p) => String(p).endsWith(FIXTURE);
  return {
    ...fs,
    existsSync: (p) => isFixture(p) || fs.existsSync(p),
    readFileSync: (p, ...rest) => (isFixture(p) ? TOML : fs.readFileSync(p, ...rest)),
  };
});

const { readWorkerConfig, serviceGraph, topoOrder } = await import('../wrangler-scan.mjs');

const env = (v) => ({ local: [], staging: v, production: [] });
const worker = (dir, name, { services = [], tail = [] } = {}) => ({
  dir,
  names: { local: null, staging: name, production: null },
  services: env(services.map((service) => ({ binding: 'B', service }))),
  tailConsumers: env(tail.map((service) => ({ service, environment: null }))),
});

describe('tail_consumers parsing', () => {
  it('tail_consumers is parsed, with its optional environment', () => {
    const t = readWorkerConfig('zz-tail-consumers-fixture').tailConsumers.staging;
    expect(`${t.length}|${t[0]?.service}|${t[0]?.environment}`).toBe(
      '1|logs-worker-staging|staging'
    );
  });
});

describe('tail_consumers in the deploy-order graph', () => {
  // The producer sorts first alphabetically, so "consumer first" cannot pass on an empty graph.
  const configs = {
    aproducer: worker('aproducer', 'aproducer', { tail: ['zconsumer'] }),
    zconsumer: worker('zconsumer', 'zconsumer'),
  };

  // The producer depends on the consumer; the reverse is also an acyclic graph.
  it('producer -> consumer edge exists', () => {
    expect([...serviceGraph(configs).aproducer].join(',')).toBe('zconsumer');
  });
  it('the edge is not reversed onto the consumer', () => {
    expect([...serviceGraph(configs).zconsumer].join(',')).toBe('');
  });
  it('topoOrder puts the consumer first', () => {
    const order = topoOrder(configs);
    expect(order.indexOf('zconsumer') < order.indexOf('aproducer')).toBe(true);
  });

  it('a [[services]] binding still produces its edge', () => {
    const svc = serviceGraph({ a: worker('a', 'a', { services: ['b'] }), b: worker('b', 'b') });
    expect([...svc.a].join(',')).toBe('b');
  });

  // A self-reference throws, where a self service binding is silently dropped.
  it('a worker tailing ITSELF is fatal', () => {
    expect(() => serviceGraph({ solo: worker('solo', 'solo', { tail: ['solo'] }) })).toThrow(
      /tail_consumer/
    );
  });

  // A self service binding is still tolerated; the asymmetry is deliberate.
  it('a worker BINDING itself is still tolerated', () => {
    const g = serviceGraph({ solo: worker('solo', 'solo', { services: ['solo'] }) });
    expect([...g.solo].length).toBe(0);
  });
});
