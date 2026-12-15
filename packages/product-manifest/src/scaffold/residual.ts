/**
 * What `pnpm gen:product` prints after it writes: each edit a fresh scaffold still needs before
 * `check:product-wiring` passes, as a command or a paste, naming the check that verifies it.
 * test/scaffold-gates.test.ts holds the list against what the oracle reports.
 */

import { d1DatabasesToCreate, envOwnerVarLine } from './d1.js';
import type { ProductSpec } from './spec.js';
import { authMigrationStepId, renderAuthMigrationStep, renderDeployStep } from './workflow.js';

/** Indent every line of a block by `pad`. */
const indent = (block: string, pad: string): string =>
  block
    .split('\n')
    .map((line) => `${pad}${line}`)
    .join('\n');

/** The residual checklist, one line per array entry. */
export function residualSteps(spec: ProductSpec): string[] {
  const lines = [
    '',
    'Still yours (everything else was written):',
    '',
    '  1. Install the new workspace + regenerate the derived config:',
    '       pnpm install',
    '       pnpm gen:public-apps && pnpm gen:topology',
    '       pnpm gen:spa-headers && pnpm gen:app-icons',
    '     The last one writes public/ icons + the web manifest. It cannot run',
    '     inside this command: it reads the BUILT manifest dist, which does not',
    '     yet contain the product whose source file was written a moment ago.',
    '     Forgetting it fails the very next push (app-icons:check, and C19).',
    '',
    '  2. Add this worker to eslint.config.js: its `workers/<dir>/**/*.ts` glob',
    '     to the promise-rules block, and `workers/<dir>/**/*.{ts,tsx}` to',
    '     REACT_FILES. Its e2e/ scripts already get node globals.',
    '     Verified by: pnpm check:product-wiring -- --only C12, and pnpm run lint',
    '',
    '  3. Provision the realm auth store and bind it (or use --provision, which',
    '     also types the owner var on the gateway Env — C3):',
    ...d1DatabasesToCreate(spec.realm).map((name) => `       npx wrangler d1 create ${name}`),
    `     Then paste the ${spec.authDbBinding} blocks that this prints:`,
    '       pnpm check:product-wiring -- --only C2',
    '     and regenerate the topology, which lists every realm database (C7):',
    '       pnpm gen:topology',
    '',
    '  4. Provision the owner allow-list (until it is set, nobody can sign in):',
    `       gh variable set ${spec.ownerVar} --env production`,
    "     add one line under the api-gateway step's extra-secrets: block in",
    '     .github/workflows/_deploy-workers.yml (C13):',
    `       ${spec.ownerVar}=\${{ vars.${spec.ownerVar} }}`,
    '     add it to [secrets] required in workers/api-gateway-worker/wrangler.toml (C24):',
    `       "${spec.ownerVar}",`,
    '     and, without --provision, to the Env interface in',
    '     workers/api-gateway-worker/src/env.ts (C3):',
    indent(envOwnerVarLine(spec.name, spec.ownerVar), '     '),
    '     For local sign-in, add it as an identity key to config/dev-secrets.json and',
    '     to the Local dev owners fields of config/op-secrets.json, then:',
    '       pnpm run gen:dev-env-template   (secrets:check warns until then)',
    '',
    '  5. Add the deploy step to the Tier 3 (frontend) block of',
    '     .github/workflows/_deploy-workers.yml (C6):',
    indent(
      renderDeployStep({ dir: spec.workerDir, workerName: spec.workerName, debugAuthToken: true }),
      '     '
    ),
    '',
    "  6. Add the realm's migration step to .github/workflows/_run-migrations.yml,",
    '     beside the other auth-realm steps (C25), and add',
    `     steps.${authMigrationStepId(spec.realm)} to its "Aggregate migration results" sums`,
    '     and status tests:',
    indent(renderAuthMigrationStep(spec.realm), '     '),
    '',
    '  7. Give its suites to CI: add',
    `       "${spec.workerDir}"`,
    '     to both the "test:coverage" and the "test:react:coverage" lists under',
    '     checks.unit.units in .github/ci-checks.json.',
    '     Verified by: pnpm run ci-test-split:check',
  ];

  if (!spec.isWorkersDev) {
    lines.push(
      '',
      `  8. Buy ${spec.zone as string} AND ${spec.stagingZone as string} (a sibling root domain — a`,
      '     staging SUBdomain has no Universal SSL coverage), add both zones, then:',
      `       pnpm provision:domain -- --product ${spec.id} --env production`
    );
  }

  lines.push('', '  Finally: pnpm check:product-wiring   (it names anything still missing)', '');
  return lines;
}
