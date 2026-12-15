/**
 * Product scaffolding, the pure half of `pnpm gen:product`. Not re-exported from the main entry,
 * since worker bundles must not carry it; the bundle-size oracle holds that line.
 */

export {
  allocatePorts,
  PORT_RANGES,
  RESERVED_PORTS,
  type AllocateOptions,
  type ClaimedPorts,
  type PortTriple,
} from './ports.js';

export {
  DEFAULT_SCAFFOLD_MODE,
  deriveProductSpec,
  deriveStagingZone,
  SCAFFOLD_MODES,
  toCamel,
  type ProductSpec,
  type ScaffoldHost,
  type ScaffoldInput,
  type ScaffoldMode as ScaffoldAccessMode,
} from './spec.js';

export { renderProductManifest, renderProductsBarrel } from './manifest.js';

export {
  d1Block,
  d1DatabaseName,
  d1DatabasesToCreate,
  d1Header,
  D1_ENVS,
  envOwnerVarLine,
  type D1BlockOptions,
  type D1Env,
} from './d1.js';

export {
  d1SectionPath,
  findBinding,
  headerPath,
  insertAfterLastEntry,
  insertInterfaceMember,
  type InsertResult,
} from './toml.js';

export {
  alignRanges,
  collectDependencyRanges,
  highestRange,
  type DeclaredDependencies,
  type DependencyRanges,
} from './deps.js';

export { residualSteps } from './residual.js';

export {
  authMigrationStepId,
  renderAuthMigrationStep,
  renderDeployCondition,
  renderDeployStep,
  type DeployStepInput,
} from './workflow.js';

export type { RenderOptions } from './spa.js';

export {
  planFailures,
  renderProduct,
  renderSpaWorker,
  scaffoldPlan,
  type ScaffoldAction,
  type ScaffoldMode,
  type ScaffoldPlanEntry,
} from './plan.js';
