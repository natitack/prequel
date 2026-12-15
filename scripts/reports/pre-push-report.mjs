#!/usr/bin/env node
/**
 * Reports the local git-hook gate from its own telemetry, to test the rule the pre-push hook is
 * built around: keep a check local iff `local cost < 750s x its catch rate`. `--verdict`
 * recomputes that budget per stage and flags the stages over it.
 * Both hooks write one file, so each report reads one hook's rows, pre-push by default.
 */
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** One wasted CI round-trip: CI wall clock + diagnose + fix + re-push. */
const CI_ROUNDTRIP_S = 750;
/** The gate's wall-clock service objective. */
const SLO_S = 90;

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

function parseSince(s) {
  const m = /^(\d+)([dhw])$/.exec(s);
  if (!m) throw new Error(`--since expects e.g. 7d, 24h, 2w (got "${s}")`);
  const mult = { h: 3600e3, d: 86400e3, w: 604800e3 }[m[2]];
  return Date.now() - Number(m[1]) * mult;
}

const sinceMs = parseSince(val('--since', '30d'));

const HOOKS = ['pre-push', 'pre-commit', 'worktree-new', 'worktree-init'];
const HOOK = val('--hook', 'pre-push');
if (!HOOKS.includes(HOOK)) {
  console.error(`--hook expects one of ${HOOKS.join(', ')} (got "${HOOK}")`);
  process.exit(2);
}
const PUSH = HOOK === 'pre-push';
/**
 * The first hook_version of each hook's current gate; earlier rows report as `legacy`.
 * pre-commit v1 also ran unit tests, so its runs are not the same population.
 */
const CURRENT_FROM = { 'pre-push': 3, 'pre-commit': 2 }[HOOK] ?? 0;

const SOURCES = [
  join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'prequel', 'hook-stats.jsonl'),
  join(process.cwd(), 'node_modules', '.cache', 'pre-push-stats.jsonl'),
];

/** Normalise both schemas onto one shape. */
function load() {
  const rows = [];
  for (const path of SOURCES) {
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      let r;
      try {
        r = JSON.parse(line);
      } catch {
        continue; // a torn line from a crashed run should not break the report
      }
      const ts = Date.parse(r.ts ?? r.timestamp ?? '');
      if (!Number.isFinite(ts) || ts < sinceMs) continue;
      if ((r.hook ?? 'pre-push') !== HOOK) continue;
      rows.push({
        ts,
        version: r.hook_version ?? 2, // legacy file predates the field
        stage: r.stage,
        duration: Number(r.duration_s ?? 0),
        // v3 records a per-stage outcome; v2 only wrote pass, skip or parallel per stage.
        outcome: r.outcome ?? r.result ?? 'pass',
        runStatus: r.run_status ?? r.outcome,
        failedStage: r.failed_stage ?? null,
        runId: r.run_id ?? `${r.timestamp}`,
        deferred: r.deferred ?? '',
        // Set only from hook_version 4: the culprit checkout's basename, empty on a clean run.
        reexec: r.reexec ?? '',
      });
    }
  }
  return rows;
}

const pct = (n, d) => (d ? (100 * n) / d : 0);
const quant = (xs, q) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const fmt = (s) =>
  s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s` : `${s}s`;

const rows = load();
if (!rows.length) {
  console.log(`No ${HOOK} telemetry in range. ${PUSH ? 'Push' : 'Commit'} something, then re-run.`);
  process.exit(0);
}

/** Group by hook version so a rewrite is comparable rather than averaged away. */
function summarise(subset) {
  const totals = subset.filter((r) => r.stage === '_total');
  const durs = totals.map((r) => r.duration);
  const stages = new Map();

  // v2 attributed failures on the _total line; map them back onto the stage.
  const legacyFails = new Map();
  for (const t of totals) {
    if (t.runStatus === 'fail' && t.failedStage) {
      const name = t.failedStage.replace(/^\[[^\]]*\]\s*/, '');
      legacyFails.set(name, (legacyFails.get(name) ?? 0) + 1);
    }
  }

  for (const r of subset) {
    if (r.stage === '_total') continue;
    const s = stages.get(r.stage) ?? { ran: [], fail: 0, capHit: 0, defer: 0, skip: 0 };
    // One chain: a separate `fail` branch counted a failed row in both `fail` and `ran`.
    // `fail_timeout` ran out of its clock: it is no catch, and not a duration either.
    if (r.outcome === 'fail_timeout') s.capHit++;
    else if (r.outcome === 'fail') s.fail++;
    else if (String(r.outcome).startsWith('defer')) s.defer++;
    else if (String(r.outcome).startsWith('skip')) s.skip++;
    else s.ran.push(r.duration);
    stages.set(r.stage, s);
  }
  for (const [name, s] of stages) s.fail += legacyFails.get(name) ?? 0;

  return { runs: totals.length, durs, stages };
}

const byVersion = new Map();
for (const r of rows) {
  const k = r.version >= CURRENT_FROM ? 'current' : 'legacy';
  if (!byVersion.has(k)) byVersion.set(k, []);
  byVersion.get(k).push(r);
}

if (has('--json')) {
  const out = {};
  for (const [k, subset] of byVersion) {
    const { runs, durs, stages } = summarise(subset);
    out[k] = {
      runs,
      p50: quant(durs, 0.5),
      p90: quant(durs, 0.9),
      max: Math.max(0, ...durs),
      underSlo: pct(durs.filter((d) => d <= SLO_S).length, durs.length),
      stages: Object.fromEntries(
        [...stages].map(([n, s]) => [
          n,
          {
            ran: s.ran.length,
            skipped: s.skip,
            deferred: s.defer,
            failed: s.fail,
            p50: quant(s.ran, 0.5),
            p90: quant(s.ran, 0.9),
          },
        ])
      ),
    };
  }
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

for (const [label, subset] of [...byVersion].sort(([a]) => (a === 'legacy' ? -1 : 1))) {
  const { runs, durs, stages } = summarise(subset);
  const under = pct(durs.filter((d) => d <= SLO_S).length, durs.length);

  console.log('');
  const heading =
    label === 'legacy'
      ? `LEGACY ${HOOK} gate (hook_version < ${CURRENT_FROM})`
      : PUSH
        ? `CURRENT gate (hook_version >= ${CURRENT_FROM})`
        : `${HOOK} gate`;
  console.log(`── ${heading} ──`);
  console.log(
    `   runs ${runs}   p50 ${fmt(quant(durs, 0.5))}   p90 ${fmt(quant(durs, 0.9))}   max ${fmt(Math.max(0, ...durs))}`
  );
  if (PUSH) console.log(`   under the ${SLO_S}s SLO: ${under.toFixed(1)}%`);
  console.log('');
  console.log('   stage             ran  skip  defer  fail   cap    p50    p90');

  for (const [name, s] of [...stages].sort((a, b) => quant(b[1].ran, 0.5) - quant(a[1].ran, 0.5))) {
    console.log(
      `   ${name.padEnd(17)} ${String(s.ran.length).padStart(3)} ${String(s.skip).padStart(5)} ` +
        `${String(s.defer).padStart(6)} ${String(s.fail).padStart(5)} ${String(s.capHit).padStart(5)} ` +
        `${fmt(quant(s.ran, 0.5)).padStart(6)} ${fmt(quant(s.ran, 0.9)).padStart(6)}`
    );
  }

  if (PUSH && has('--verdict')) {
    console.log('');
    console.log(`   VERDICT — a stage's local time budget is ${CI_ROUNDTRIP_S}s x its catch rate.`);
    console.log('   stage             p50 cost   catch%    budget   verdict');
    for (const [name, s] of stages) {
      // `capHit` is in `attempts`, since the stage ran, but not in the catch numerator.
      const attempts = s.ran.length + s.fail + s.capHit;
      if (!attempts) continue;
      const catchRate = s.fail / attempts;
      const budget = CI_ROUNDTRIP_S * catchRate;
      const cost = quant(s.ran, 0.5);
      const ok = cost <= budget;
      // A sub-second safety oracle is exempt from the arithmetic, since flagging it is noise.
      const exempt = cost <= 2;
      const verdict = exempt
        ? 'exempt (sub-2s safety oracle)'
        : ok
          ? 'within budget'
          : `OVER by ${(cost - budget).toFixed(0)}s`;
      console.log(
        `   ${name.padEnd(17)} ${String(cost + 's').padStart(9)} ${(100 * catchRate).toFixed(1).padStart(7)}% ` +
          `${budget.toFixed(0).padStart(8)}s   ${verdict}`
      );
    }
  }

  const deferRuns = subset.filter((r) => r.stage === '_total' && r.deferred).length;
  if (PUSH && label === 'current' && runs) {
    const dr = pct(deferRuns, runs);
    console.log('');
    console.log(`   deferral rate: ${dr.toFixed(1)}% of runs deferred at least one check.`);

    // A safety oracle deferred means the gate stopped gating; a slow `typecheck` does not.
    // The class is derived from `run_stage <name>` in the hook, so no name list drifts.
    const phase1 = new Set();
    for (const hookPath of [join(ROOT, '.husky/pre-push')]) {
      if (!existsSync(hookPath)) continue;
      for (const m of readFileSync(hookPath, 'utf8').matchAll(/^run_stage\s+(\S+)/gm)) {
        phase1.add(m[1]);
      }
    }
    if (phase1.size > 0) {
      const oracleRuns = subset.filter(
        (r) =>
          r.stage === '_total' &&
          r.deferred &&
          String(r.deferred)
            .split(/[\s,]+/)
            .filter(Boolean)
            .some((n) => phase1.has(n))
      ).length;
      const or = pct(oracleRuns, runs);
      console.log(
        `                  of which Phase 1 safety oracles: ${or.toFixed(1)}% ` +
          `(${oracleRuns}/${runs}); the rest is Phase 2 correctness.`
      );
      if (or > 20) {
        console.log('   ⚠️  Above 20% on SAFETY ORACLES: the gate is fast but has stopped');
        console.log('       protecting. Fix the slow stage or move it to CI explicitly.');
      } else if (dr > 20) {
        console.log(
          `   ℹ️  The headline ${dr.toFixed(1)}% is above 20%, but it is Phase 2 correctness ` +
            `(typecheck),`
        );
        console.log(
          '       which is a REQUIRED gate in CI and is meant to defer on a slow box. Watch it,'
        );
        console.log('       but it is not the failure the threshold was written for.');
      }
    } else if (dr > 20) {
      console.log('   ⚠️  Above 20%: the gate is fast but has stopped protecting. Fix the');
      console.log('       slow stage or demote it explicitly — do not let this drift.');
    }
    const off = subset.filter((r) => r.outcome === 'skip_off').length;
    if (off) {
      console.log(
        `   ⚠️  PREPUSH_OFF used on ${off} run(s) — the numbers above are survivorship-biased.`
      );
    }

    // Only version 4 rows count: older copies cannot report the field.
    // A standing zero is the only evidence that could retire the guard.
    const canReport = subset.filter((r) => r.stage === '_total' && r.version >= 4);
    if (canReport.length) {
      const rx = canReport.filter((r) => r.reexec);
      console.log(
        `   cross-checkout re-exec: ${pct(rx.length, canReport.length).toFixed(1)}% of ` +
          `${canReport.length} run(s) able to report it.`
      );
      if (rx.length) {
        const from = [...new Set(rx.map((r) => r.reexec))].join(', ');
        console.log(
          `   ⚠️  git resolved the hook in the wrong checkout on ${rx.length} run(s) (${from}).`
        );
        console.log('       The gate that ran was the right one — the guard saw to that — but');
        console.log('       the resolution is still broken: run `pnpm run hooks:check` there.');
      }
    }
  }
}
console.log('');
