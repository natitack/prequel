import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Pins the pricing defaults of `scripts/reports/session-report.mjs`. The dollar figure is a
 * conversion, not a bill; `MODEL_RATES` is empty, so every call converts at the Opus card.
 */
const SCRIPT = join(process.cwd(), 'reports', 'session-report.mjs');
const fixtureRoot = mkdtempSync(join(tmpdir(), 'sessrepdefaults-'));
const projectDir = join(fixtureRoot, '-defaults-project');
mkdirSync(projectDir, { recursive: true });
writeFileSync(
  join(projectDir, 'aaaaaaaa-0000-0000-0000-000000000001.jsonl'),
  [
    // One opus call, 1M cache-read, above the long-context boundary.
    '{"type":"assistant","uuid":"p1","requestId":"req_P1","timestamp":"2026-08-07T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":1000000,"output_tokens":0},"content":[{"type":"text","text":"x"}]}}',
    // Haiku converts at the Opus card too, because `MODEL_RATES` is empty.
    '{"type":"assistant","uuid":"p2","requestId":"req_P2","timestamp":"2026-08-07T10:01:00Z","message":{"model":"claude-haiku-4-5-20251001","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":1000000,"output_tokens":0},"content":[{"type":"text","text":"x"}]}}',
    '',
  ].join('\n')
);

afterAll(() => {
  rmSync(fixtureRoot, { recursive: true, force: true });
});

const spawnReport = (...flags) => {
  const r = spawnSync('node', [SCRIPT, '--root', fixtureRoot, '--json', ...flags], {
    encoding: 'utf8',
  });
  expect(r.status, `spawn stderr: ${r.stderr}`).toBe(0);
  return JSON.parse(r.stdout);
};

describe('session-report pricing defaults', () => {
  it('prices one million cache-read tokens at exactly the Opus card with the multiplier at 1', () => {
    const j = spawnReport();
    expect(j.sessions).toHaveLength(1);
    expect(j.sessions[0].estimatedUsd).toBeCloseTo(3.0, 4);
  });

  it('converts every model at the Opus card because no per-model table is shipped', () => {
    const j = spawnReport();
    // A default haiku card in `MODEL_RATES` would change this $3.0000 figure.
    expect(j.sessions[0].estimatedUsd).toBeCloseTo(3.0, 4);
    expect(j.sessions[0].calls).toBe(2);
  });

  it('ignores --long-context-mult', () => {
    const withFlag = spawnReport('--long-context-mult', '2');
    const without = spawnReport();
    expect(withFlag.sessions[0].estimatedUsd).toBe(without.sessions[0].estimatedUsd);
    expect(withFlag.sessions[0].estimatedUsd).toBeCloseTo(3.0, 4);
  });
});
