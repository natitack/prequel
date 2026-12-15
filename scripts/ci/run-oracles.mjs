#!/usr/bin/env node
// Runs the oracle wall: every script in .github/ci-oracles.json, in order.
// `--only <script>` runs one. scripts/lib/ci-oracles.mjs
import { parseArgs } from 'node:util';
import { loadOraclesIfAny, runOracles, scriptRunner, selectOracles } from '../lib/ci-oracles.mjs';
import { REPO_ROOT as ROOT } from '../lib/repo-root.mjs';

const { values } = parseArgs({ options: { only: { type: 'string' } } });
const scripts = selectOracles(loadOraclesIfAny(ROOT), values.only);
const log = (line) => console.log(line);
const { failed } = runOracles(scripts, { log, exec: scriptRunner(ROOT, { log }) });
process.exit(failed.length === 0 ? 0 : 1);
