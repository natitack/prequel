import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLayout, collectInputs, readmeDirectories } from '../check-scripts-layout.mjs';

/**
 * `scripts-layout:check` holds `scripts/` to its family directories. Each case hands the pure
 * `checkLayout` one defect in an otherwise valid world; the last cases run the real tree.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const README = [
  '# Scripts',
  '',
  '| Directory  | What lives there | Documented in |',
  '| ---------- | ---------------- | ------------- |',
  '| `oracles/` | oracles          | AGENTS.md     |',
  '| `gen/`     | generators       | AGENTS.md     |',
  '| `db/`      | database         | below         |',
  '',
  '| Script | Purpose |',
  '| `notes/` | a later table, which is not the map |',
];

const world = (over = {}) => ({
  tracked: [
    'scripts/README.md',
    'scripts/package.json',
    'scripts/oracles/check-a.mjs',
    'scripts/oracles/__tests__/check-a.test.mjs',
    'scripts/gen/gen-a.mjs',
    'scripts/db/d1-migrate.js',
  ],
  ledger: {
    rootFiles: { 'README.md': 'the map', 'package.json': 'the workspace' },
    homes: {
      'check-': 'oracles',
      'validate-': 'oracles',
      'gen-': 'gen',
      'backfill-': 'db/backfill',
    },
    strays: {},
    unwiredOracles: {},
  },
  readme: README.join('\n'),
  gateTexts: new Map([['.husky/pre-push', 'node scripts/oracles/check-a.mjs']]),
  scripts: {},
  readFile: () => null,
  ...over,
});

const ids = (problems) => problems.map((p) => p.id);
const only = (problems, id) => problems.filter((p) => p.id === id);
const withTracked = (...extra) => world().tracked.concat(extra);

describe('readmeDirectories', () => {
  it('reads the first table of the README as the map, and nothing after it', () => {
    expect(readmeDirectories(README.join('\n'))).toEqual(['oracles', 'gen', 'db']);
  });
});

describe('checkLayout — a valid world', () => {
  it('reports nothing', () => {
    expect(checkLayout(world())).toEqual([]);
  });
});

describe('L1 — files directly under scripts/', () => {
  it('refuses an undeclared root file, naming it and the ledger', () => {
    const problems = checkLayout(world({ tracked: withTracked('scripts/notes.mjs') }));
    expect(ids(problems)).toEqual(['L1']);
    expect(problems[0].msg).toContain('scripts/notes.mjs');
    expect(problems[0].msg).toContain('config/scripts-layout.json');
  });

  it('refuses a declared root file that is no longer tracked', () => {
    const w = world();
    w.ledger.rootFiles['vitest.config.mjs'] = 'the suite';
    const problems = checkLayout(w);
    expect(ids(problems)).toEqual(['L1']);
    expect(problems[0].msg).toContain('vitest.config.mjs');
  });
});

describe('L2 — family directories are the README map', () => {
  it('refuses a directory the map does not name', () => {
    const problems = checkLayout(world({ tracked: withTracked('scripts/tools/thing.mjs') }));
    expect(ids(problems)).toEqual(['L2']);
    expect(problems[0].msg).toContain('scripts/tools/');
    expect(problems[0].msg).toContain('scripts/README.md');
  });

  it('refuses a map row naming a directory that holds nothing', () => {
    const readme = README.join('\n').replace('| `db/`      |', '| `data/`    |');
    const problems = checkLayout(world({ readme }));
    expect(ids(problems).sort()).toEqual(['L2', 'L2']);
    expect(problems.map((p) => p.msg).join('\n')).toContain('`data/`');
  });
});

describe('L3 — a prefixed file lives in its home', () => {
  it('refuses a check- script outside oracles/', () => {
    const problems = checkLayout(world({ tracked: withTracked('scripts/db/check-thing.mjs') }));
    expect(ids(problems)).toEqual(['L3']);
    expect(problems[0].msg).toContain('scripts/oracles/');
  });

  it('refuses a backfill that is not archived under db/backfill/', () => {
    const problems = checkLayout(world({ tracked: withTracked('scripts/db/backfill-x.ts') }));
    expect(ids(problems)).toEqual(['L3']);
    expect(problems[0].msg).toContain('scripts/db/backfill/');
  });

  it('leaves test suites alone, which are named after their subject', () => {
    const tracked = withTracked('scripts/db/__tests__/check-thing.test.mjs');
    expect(checkLayout(world({ tracked }))).toEqual([]);
  });
});

describe('L4 — a home holds only its own prefix', () => {
  it('refuses an unprefixed file in gen/', () => {
    const problems = checkLayout(world({ tracked: withTracked('scripts/gen/helper.mjs') }));
    expect(ids(problems)).toEqual(['L4']);
    expect(problems[0].msg).toContain('scripts/gen/helper.mjs');
  });

  it('accepts one declared as a stray, and refuses the declaration once it is gone', () => {
    const w = world({ tracked: withTracked('scripts/gen/helper.mjs') });
    w.ledger.strays['gen/helper.mjs'] = 'imported by gen-a.mjs';
    expect(checkLayout(w)).toEqual([]);
    w.tracked = world().tracked;
    expect(ids(checkLayout(w))).toEqual(['L4']);
  });
});

describe('L5 — every test suite sits in a __tests__/ directory', () => {
  it('refuses a suite beside its subject, which vitest would never collect', () => {
    const problems = checkLayout(world({ tracked: withTracked('scripts/db/d1.test.mjs') }));
    expect(ids(problems)).toEqual(['L5']);
    expect(problems[0].msg).toContain('scripts/db/__tests__/');
  });

  it('refuses a vitest suite in the shell-suite directory', () => {
    const problems = checkLayout(
      world({ tracked: withTracked('scripts/__tests__/x.test.mjs', 'scripts/__tests__/y.test.sh') })
    );
    expect(ids(problems)).toEqual(['L2', 'L5']);
    expect(only(problems, 'L5')[0].msg).toContain('scripts/__tests__/x.test.mjs');
  });
});

describe('L6 — every oracle is run by a gate', () => {
  const tracked = withTracked('scripts/oracles/check-new.sh');

  it('refuses an oracle nothing runs', () => {
    const problems = checkLayout(world({ tracked }));
    expect(ids(problems)).toEqual(['L6']);
    expect(problems[0].msg).toContain('scripts/oracles/check-new.sh');
    expect(problems[0].msg).toContain('unwiredOracles');
  });

  it('does not count a comment that only mentions it', () => {
    const gateTexts = new Map([
      ['.husky/pre-push', 'node scripts/oracles/check-a.mjs\n# see scripts/oracles/check-new.sh'],
    ]);
    expect(ids(checkLayout(world({ tracked, gateTexts })))).toEqual(['L6']);
  });

  it('counts a workflow that runs it', () => {
    const gateTexts = new Map(world().gateTexts);
    gateTexts.set('.github/workflows/ci.yml', '      - run: bash scripts/oracles/check-new.sh');
    expect(checkLayout(world({ tracked, gateTexts }))).toEqual([]);
  });

  it('counts a *:check alias, and not any other script', () => {
    const body = 'bash scripts/oracles/check-new.sh';
    expect(checkLayout(world({ tracked, scripts: { 'new:check': body } }))).toEqual([]);
    expect(ids(checkLayout(world({ tracked, scripts: { 'new:probe': body } })))).toEqual(['L6']);
  });

  it('counts an oracle that a gated oracle runs, and not one only a comment there names', () => {
    const readFile = (rel) =>
      rel === 'scripts/oracles/check-a.mjs'
        ? "spawnSync('bash', ['scripts/oracles/check-new.sh'])"
        : null;
    expect(checkLayout(world({ tracked, readFile }))).toEqual([]);
    const commented = () => '# scripts/oracles/check-new.sh does the rest';
    expect(ids(checkLayout(world({ tracked, readFile: commented })))).toEqual(['L6']);
  });

  it('accepts a declared exemption, and refuses it once it is stale', () => {
    const w = world({ tracked });
    w.ledger.unwiredOracles['oracles/check-new.sh'] = 'queries a live API';
    expect(checkLayout(w)).toEqual([]);

    w.scripts = { 'new:check': 'bash scripts/oracles/check-new.sh' };
    expect(ids(checkLayout(w))).toEqual(['L6']);

    w.scripts = {};
    w.tracked = world().tracked;
    expect(ids(checkLayout(w))).toEqual(['L6']);
  });
});

describe('L7 — an archived backfill says when it ran', () => {
  const tracked = withTracked('scripts/db/backfill/backfill-x.ts');
  const readme = README.join('\n');

  it('refuses one with no Ran: line', () => {
    const problems = checkLayout(
      world({ tracked, readme, readFile: () => '/**\n * Backfill.\n */' })
    );
    expect(ids(problems)).toEqual(['L7']);
    expect(problems[0].msg).toContain('Ran:');
  });

  it('accepts a date, or an explicit unrecorded', () => {
    for (const line of [
      ' * Ran: 2026-04-27 against staging',
      ' * Ran: unrecorded — landed 2026-04-27',
    ]) {
      expect(checkLayout(world({ tracked, readme, readFile: () => `/**\n${line}\n */` }))).toEqual(
        []
      );
    }
  });
});

describe('L8 — the ledger and the derivation', () => {
  it('refuses a declaration with no reason', () => {
    const w = world();
    w.ledger.rootFiles['package.json'] = ' ';
    const problems = checkLayout(w);
    expect(ids(problems)).toEqual(['L8']);
    expect(problems[0].msg).toContain('package.json');
  });

  it('refuses an empty derivation rather than calling it clean', () => {
    expect(ids(checkLayout(world({ tracked: [] })))).toContain('L8');
  });

  it('refuses a README with no map', () => {
    expect(ids(checkLayout(world({ readme: '# Scripts\n\nNo table.' })))).toContain('L8');
  });
});

describe('the real tree', () => {
  it('is clean', () => {
    expect(checkLayout(collectInputs(ROOT))).toEqual([]);
  });

  it('exits 0 from the command line and says what it checked', () => {
    const run = spawnSync('node', ['scripts/oracles/check-scripts-layout.mjs'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/✓ scripts-layout:check — \d+ files/);
  });
});
