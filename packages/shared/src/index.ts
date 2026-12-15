/**
 * @workers/shared
 * Shared utilities and types for Cloudflare Workers
 */

export type { ServiceAuthEnv, UserContext, GatewayAuthInfo } from './types/auth.js';

export {
  ApiError,
  NotFoundError,
  ServiceBindingError,
  handleApiError,
  handleApiErrorWithTrace,
  withErrorHandler,
  zodIssueErrorResponse,
  type ErrorResponse,
  type TracedErrorResponse,
  type ErrorChainEntry,
  type ZodIssueErrorResponse,
} from './utils/error-handling.js';

export { FixedWorkersKVStore, type WorkersKVStoreOptions } from './utils/rate-limiter.js';

export {
  applyApiWrapperMiddleware,
  createPathMatcher,
  type ApiWrapperMiddlewareOptions,
} from './middleware/api-wrapper-middleware.js';

export {
  timingSafeEqual,
  signGatewayRequest,
  validateGatewayRequest,
} from './utils/internal-auth.js';

// Placeholder secrets let a worker boot on a fresh clone; its features refuse, not the door.
export { LOCAL_PLACEHOLDER_SECRET, isPlaceholderSecret } from './utils/local-placeholder.js';

// Fails closed on a malformed `X-User-Context`: `validateGatewayRequest` depends on it.
export { userContextSchema } from './schemas/auth.js';

export { arrayBufferToBase64, base64ToUint8Array } from './utils/base64.js';

export {
  serviceAuthServer,
  blockDirectHTTP,
  requireServiceAuth,
  type ServiceAuthVariables,
} from './middleware/service-auth.js';

export {
  generateTraceId,
  generateSpanId,
  extractTraceContext,
  addTraceHeaders,
  createTraceHeaders,
  formatTraceForLog,
  TRACE_ID_HEADER,
  SPAN_ID_HEADER,
  PARENT_SPAN_ID_HEADER,
  type TraceContext,
} from './utils/tracing.js';

export {
  tracingMiddleware,
  getTraceContext,
  getTraceId,
  type TracingVariables,
} from './middleware/tracing.js';

export {
  createLogger,
  logSafeFields,
  redactEmail,
  redactEmailsInText,
  StructuredLogger,
  LOG_FIELD_MAX_CHARS,
  LOG_FIELD_MAX_KEYS,
  LOG_FIELDS_DROPPED_KEY,
  UNSAFE_LOG_FIELD,
  isLogQuiet,
  type LogLevel,
  type LogEntry,
  type LoggerConfig,
  type LogFields,
  type LogFieldValue,
} from './utils/structured-logger.js';

// A fast non-cryptographic hash, for sampling and bucketing.
export { fnv1a32, fnv1a32Hex } from './utils/fnv.js';
export { envRecord, isRecord } from './utils/records.js';
export {
  loggingMiddleware,
  bindLogFields,
  getLogger,
  type LoggingVariables,
  type LoggingMiddlewareOptions,
} from './middleware/logging.js';

export {
  debugAuth,
  isDebugMode,
  isTestSwitchEnvironment,
  DEBUG_TOKEN_HEADER,
  type DebugAuthEnv,
  type DebugAuthVariables,
} from './middleware/debug-auth.js';

export {
  maintenanceGate,
  MAINTENANCE_HEADER,
  type MaintenanceEnv,
  type MaintenanceOptions,
} from './middleware/maintenance.js';

export { flagsMiddleware, type FlagReader } from './flags/index.js';

export {
  createDebugEndpoints,
  redactSensitiveHeaders,
  type DebugEndpoints,
} from './utils/debug-endpoints.js';

export { TEST_GATEWAY_SECRET, createGatewayTestRequest } from './utils/test-helpers.js';
export {
  IDENTITY_SIGNATURE_HEADER,
  IDENTITY_SKEW_MS,
  claimFor,
  identityKeysOf,
  identitySignatureFor,
  signIdentity,
  verifyIdentity,
} from './utils/identity-signing.js';

// A promise shared across requests, and the context that holds a request open for one.
export {
  callServiceBinding,
  createAuthenticatedRpcClient,
  type CallServiceBindingOptions,
  type CreateAuthenticatedRpcClientOptions,
} from './utils/service-binding-helpers.js';

export {
  healthStatusSchema,
  healthQuerySchema,
  healthResponseSchema,
  workerHealthSchema,
  externalDependencyHealthSchema,
  aggregateHealthResponseSchema,
  healthSummarySchema,
  type HealthStatus,
  type HealthResponse,
  type WorkerHealth,
  type ExternalDependencyHealth,
  type AggregateHealthResponse,
} from './schemas/health.js';

// Sign-in invitations (owner-gated /invitations on invite-only products)
export {
  invitationStatusSchema,
  invitationSummarySchema,
  createInvitationRequestSchema,
  type InvitationStatus,
  type InvitationSummary,
} from './schemas/invitations.js';

export {
  checkWorkerHealth,
  aggregateHealthStatus,
  createLeafHealthResponse,
  logHealthCheck,
  createHealthCheckLog,
  HEALTH_CHECK_TIMEOUT_MS,
  type HealthCheckOptions,
  type HealthCheckLogEntry,
} from './utils/health-check.js';

export {
  createHealthEndpointHandler,
  d1HealthProbe,
  type HealthEndpointConfig,
} from './utils/health-endpoint.js';

export { envValidator } from './utils/env-validator.js';

export {
  primaryHueSchema,
  themeModeSchema,
  colorHarmonySchema,
  secondarySourceSchema,
  themePreferencesSchema,
  uiPreferencesSchema,
  userPreferencesSchema,
  DEFAULT_PREFERENCES,
  THEME_MODE_LABELS,
  type SecondarySource,
  type ThemeMode,
  type UserPreferences,
} from './schemas/preferences.js';

export { createOpenApiRouter, openApiValidationHook } from './factories/create-openapi-router.js';

export {
  applyStandardWorkerMiddleware,
  baseServiceEnvSchema,
  type StandardWorkerMiddlewareOptions,
} from './factories/apply-standard-worker-middleware.js';

export {
  registerOpenApiSpec,
  DEFAULT_OPENAPI_CONFIG,
  type OpenApiSpecConfig,
} from './integrations/openapi-spec.js';

export {
  registerScalarUI,
  DEFAULT_SCALAR_CONFIG,
  type ScalarUiConfig,
} from './integrations/scalar-ui.js';

export { createRoute, z } from '@hono/zod-openapi';
