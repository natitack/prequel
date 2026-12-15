import { describe, expect, it } from 'vitest';
import { parseToml, workerConfigFromText } from '../wrangler-scan.mjs';

/**
 * `[secrets] required` and `[vars]` as the scanner reports them per env. The
 * product-wiring oracle's C24 reads nothing else, so a parse that loses a name
 * here is a name C24 cannot see.
 */

const TOML = `name = "w"

[vars]
WORKER_ID = "w"
ENVIRONMENT = "local"
COMPLEX = { a = 1 }

[secrets]
required = [
  "GATEWAY_SECRET", # trailing comment
  "OTHER",
]

[durable_objects]
bindings = [
  { name = "DO", class_name = "Do" },
]

[env.staging]
name = "w-staging"

[env.staging.vars]
WORKER_ID = "w-staging"

[env.staging.secrets]
required = []

[env.production]
name = "w"
`;

describe('parseToml', () => {
  it('joins a multi-line string array, trailing comma and comments included', () => {
    const secrets = parseToml(TOML).find((s) => s.path === 'secrets');
    expect(secrets.keys.required).toEqual(['GATEWAY_SECRET', 'OTHER']);
    expect(secrets.names).toEqual(['required']);
  });

  it('still leaves an array of inline tables out of keys, and resumes after it', () => {
    const sections = parseToml(TOML);
    const dos = sections.find((s) => s.path === 'durable_objects');
    expect(dos.names).toEqual(['bindings']);
    expect(dos.keys.bindings).toBeUndefined();
    expect(sections.find((s) => s.env === 'staging' && s.path === '').keys.name).toBe('w-staging');
  });

  it('keeps a single-line array parsing as it did', () => {
    const [root] = parseToml('compatibility_flags = ["nodejs_compat", "x"]\ncrons = []\n');
    expect(root.keys).toEqual({ compatibility_flags: ['nodejs_compat', 'x'], crons: [] });
  });
});

describe('workerConfigFromText — secrets and vars', () => {
  const cfg = workerConfigFromText('w', TOML);

  it('reports required per env, null where no [secrets] table exists', () => {
    expect(cfg.secretsRequired).toEqual({
      local: ['GATEWAY_SECRET', 'OTHER'],
      staging: [],
      production: null,
    });
  });

  it('names every [vars] key per env, whatever its value', () => {
    expect(cfg.varNames).toEqual({
      local: ['WORKER_ID', 'ENVIRONMENT', 'COMPLEX'],
      staging: ['WORKER_ID'],
      production: [],
    });
  });

  it('reads a [secrets] table with no required key as an empty list', () => {
    expect(workerConfigFromText('w', '[secrets]\n').secretsRequired.local).toEqual([]);
  });

  it('refuses a required it cannot read rather than calling it empty', () => {
    expect(() =>
      workerConfigFromText('w', '[env.staging]\n[env.staging.secrets]\nrequired = "X"\n')
    ).toThrow(/workers\/w\/wrangler\.toml \[env\.staging\.secrets\] required/);
    expect(() => workerConfigFromText('w', '[secrets]\nrequired = [X]\n')).toThrow(
      /\[secrets\] required is not an array/
    );
  });
});
