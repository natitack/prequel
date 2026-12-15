import { afterAll, describe, expect, it } from 'vitest';
import { renderStub } from '../../gen/gen-skill-stubs.mjs';
import { fixtureTrees, run, stage, write } from './oracle-fixture.mjs';

/**
 * `check-skills.mjs` finds the repository through `gen-skill-stubs.mjs`'s
 * `REPO`, which is that module's own location, so each case stages both into a
 * fixture tree and the copies read it as theirs.
 */
const trees = fixtureTrees('skills');
afterAll(trees.cleanup);

const FM = 'name: demo\ndescription: Demo skill. Trigger: "demo".';
const source = (fm = FM) => `---\n${fm}\n---\n\nDo the demo.\n`;

function skills({ sources = { demo: source() }, stubs = { demo: renderStub('demo', FM) } } = {}) {
  const root = trees.tree();
  const oracle = stage(root, 'scripts/oracles/check-skills.mjs');
  for (const [name, text] of Object.entries(sources))
    write(root, `.agents/skills/${name}/SKILL.md`, text);
  for (const [name, text] of Object.entries(stubs))
    write(root, `.claude/skills/${name}/SKILL.md`, text);
  return run(process.execPath, [oracle], { cwd: root });
}

describe('check-skills.mjs', () => {
  it('accepts a source whose stub is exactly what the generator renders', () => {
    const r = skills();
    expect(r.code).toBe(0);
    expect(r.out).toContain('1 skills in .agents/skills/, 1 stubs in .claude/skills/');
  });

  it('S1 refuses a source with no stub', () => {
    const r = skills({ stubs: {} });
    expect(r.code).toBe(1);
    expect(r.out).toContain('S1  .agents/skills/demo/ has no stub at .claude/skills/demo/SKILL.md');
  });

  it('S1 refuses an orphan stub whose source is gone', () => {
    const r = skills({ stubs: { demo: renderStub('demo', FM), ghost: renderStub('ghost', FM) } });
    expect(r.code).toBe(1);
    expect(r.out).toContain(
      'S1  .claude/skills/ghost/SKILL.md points at .agents/skills/ghost/SKILL.md'
    );
  });

  it('S2 refuses a stub whose front matter drifted from its source', () => {
    const r = skills({ sources: { demo: source(`${FM} Retuned.`) } });
    expect(r.code).toBe(1);
    expect(r.out).toContain(
      'S2  .claude/skills/demo/SKILL.md is not what `pnpm run gen:skills` would write'
    );
    expect(r.out).toContain('its front matter no longer matches the source');
  });

  it('S2 refuses a source with no parseable front matter', () => {
    const r = skills({ sources: { demo: 'Do the demo.\n' } });
    expect(r.code).toBe(1);
    expect(r.out).toContain('S2  .agents/skills/demo/SKILL.md has no parseable front matter');
  });

  it('S3 refuses a tree with no skills at all rather than passing over zero', () => {
    const r = skills({ sources: {}, stubs: {} });
    expect(r.code).toBe(1);
    expect(r.out).toContain('S3  no skills under .agents/skills/');
  });
});
