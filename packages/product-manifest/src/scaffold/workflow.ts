/** The workflow steps a new product needs, as YAML; `check-product-wiring` prints the same text. */

import { d1DatabaseName } from './d1.js';

export interface DeployStepInput {
  readonly dir: string;
  readonly workerName: string;
  readonly stagingOnly?: boolean;
  readonly debugAuthToken?: boolean;
}

/** The plan step prints `<dir>=false` to skip a worker, so an unprinted output must not deploy. */
export function renderDeployCondition(input: Pick<DeployStepInput, 'dir' | 'stagingOnly'>): string {
  const planned = `steps.plan.outputs.${input.dir} != 'false'`;
  return input.stagingOnly
    ? `if: \${{ inputs.environment == 'staging' && ${planned} }}`
    : `if: \${{ ${planned} }}`;
}

export function renderDeployStep(input: DeployStepInput): string {
  return [
    `  - name: Deploy ${input.dir}`,
    `    ${renderDeployCondition(input)}`,
    '    uses: ./.github/actions/deploy-worker',
    '    with:',
    `      worker-name: ${input.workerName}`,
    `      worker-path: workers/${input.dir}`,
    '      environment: ${{ inputs.environment }}',
    '      cloudflare-api-token: ${{ secrets.CLOUDFLARE_API_TOKEN }}',
    '      cloudflare-account-id: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}',
    ...(input.debugAuthToken ? ['      debug-auth-token: ${{ secrets.DEBUG_AUTH_TOKEN }}'] : []),
  ].join('\n');
}

/** The `id:` of a realm's migration step, which the aggregate step reads its outputs by. */
export function authMigrationStepId(realm: string): string {
  return `auth-${realm}-migrations`;
}

/** Without this step a new realm's database has no tables, and every sign-in fails. */
export function renderAuthMigrationStep(realm: string): string {
  const title = realm.charAt(0).toUpperCase() + realm.slice(1);
  const staging = d1DatabaseName(realm, 'staging');
  const production = d1DatabaseName(realm, 'production');
  return [
    `  - name: Run Auth ${title}-Realm DB Migrations`,
    `    id: ${authMigrationStepId(realm)}`,
    '    if: always()',
    '    uses: ./.github/actions/run-d1-migrations',
    '    with:',
    '      worker-path: workers/api-gateway-worker',
    `      database-name: \${{ inputs.environment == 'staging' && '${staging}' || '${production}' }}`,
    '      environment: ${{ inputs.environment }}',
    '      cloudflare-api-token: ${{ secrets.CLOUDFLARE_API_TOKEN }}',
    '      cloudflare-account-id: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}',
  ].join('\n');
}
