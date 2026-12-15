#!/usr/bin/env node
/**
 * skills:check: each `.claude/skills/` stub must be the byte-identical render of its
 * `.agents/skills/` source. A stale stub routes Claude Code on old wording while other harnesses
 * routes on the new one, and nothing looks broken. Zero sources is refused, since a
 * missing directory once let `mcp:check` pass on 0 prompts.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  REPO,
  SOURCE_DIR,
  STUB_DIR,
  frontMatter,
  renderStub,
  sourceSkills,
} from '../gen/gen-skill-stubs.mjs';

const problems = [];
const fail = (id, msg) => problems.push(`  ${id}  ${msg}`);

const sources = sourceSkills();

// S3 — refuse zero.
if (sources.length === 0) {
  fail(
    'S3',
    `no skills under ${SOURCE_DIR}/. If they moved, this gate and mcp:check both need repointing.`
  );
}

const stubRoot = path.join(REPO, STUB_DIR);
const stubs = fs.existsSync(stubRoot)
  ? fs
      .readdirSync(stubRoot)
      .sort()
      .filter((d) => fs.existsSync(path.join(stubRoot, d, 'SKILL.md')))
  : [];

// S1 — both directions.
for (const name of sources) {
  if (!stubs.includes(name)) {
    fail(
      'S1',
      `${SOURCE_DIR}/${name}/ has no stub at ${STUB_DIR}/${name}/SKILL.md — Claude Code cannot see this skill. Run \`pnpm run gen:skills\`.`
    );
  }
}
for (const name of stubs) {
  if (!sources.includes(name)) {
    fail(
      'S1',
      `${STUB_DIR}/${name}/SKILL.md points at ${SOURCE_DIR}/${name}/SKILL.md, which does not exist — an orphan stub still registers as /${name}. Run \`pnpm run gen:skills\`.`
    );
  }
}

// S2 — byte-compare against the same renderer the generator uses.
for (const name of sources.filter((n) => stubs.includes(n))) {
  const src = fs.readFileSync(path.join(REPO, SOURCE_DIR, name, 'SKILL.md'), 'utf8');
  const fm = frontMatter(src);
  if (fm === null) {
    fail(
      'S2',
      `${SOURCE_DIR}/${name}/SKILL.md has no parseable front matter (\`---\` fences), so it is invisible to both the stub generator and mcp-server.mjs.`
    );
    continue;
  }
  const actual = fs.readFileSync(path.join(stubRoot, name, 'SKILL.md'), 'utf8');
  const expected = renderStub(name, fm);
  if (actual !== expected) {
    const why = actual.includes(fm)
      ? 'its body has drifted from the generated template'
      : 'its front matter no longer matches the source — the two harnesses would route on different descriptions';
    fail(
      'S2',
      `${STUB_DIR}/${name}/SKILL.md is not what \`pnpm run gen:skills\` would write: ${why}.`
    );
  }
}

if (problems.length) {
  console.error('✗ skills:check');
  for (const p of problems) console.error(p);
  console.error(
    `\n  ${problems.length} problem(s). \`pnpm run gen:skills\` fixes every S1/S2 above.`
  );
  process.exit(1);
}

console.log(
  `✓ skills:check — ${sources.length} skills in ${SOURCE_DIR}/, ${stubs.length} stubs in ${STUB_DIR}/`
);
