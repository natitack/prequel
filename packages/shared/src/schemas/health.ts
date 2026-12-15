/** Health check schemas for service binding chain monitoring. */
import { z } from '@hono/zod-openapi';

export const healthStatusSchema = z
  .enum(['healthy', 'degraded', 'unhealthy'])
  .openapi({ description: 'Service health status', example: 'healthy' });
export type HealthStatus = z.infer<typeof healthStatusSchema>;

export const externalDependencyHealthSchema = z
  .object({
    name: z.string().openapi({ description: 'Dependency name', example: 'Nominatim API' }),
    status: healthStatusSchema,
    responseTimeMs: z.number().optional().openapi({ description: 'Response time in milliseconds' }),
    lastChecked: z.string().openapi({ description: 'ISO 8601 timestamp of last check' }),
    error: z.string().optional().openapi({ description: 'Error message if unhealthy' }),
  })
  .openapi('ExternalDependencyHealth');
export type ExternalDependencyHealth = z.infer<typeof externalDependencyHealthSchema>;

/** Explicit type, because zod cannot infer the recursive `dependencies` field. */
export interface WorkerHealth {
  workerId: string;
  status: HealthStatus;
  responseTimeMs?: number;
  error?: string;
  /** The commit a self-hosted service was built from, when it says. */
  revision?: string;
  dependencies?: WorkerHealth[];
  externalDependencies?: ExternalDependencyHealth[];
}

const baseWorkerHealthSchema = z.object({
  workerId: z.string().openapi({ description: 'Worker identifier' }),
  status: healthStatusSchema,
  responseTimeMs: z.number().optional().openapi({ description: 'Response time in milliseconds' }),
  error: z.string().optional().openapi({ description: 'Error message if unhealthy' }),
  revision: z
    .string()
    .optional()
    .openapi({ description: 'The commit a self-hosted service was built from' }),
  externalDependencies: z
    .array(externalDependencyHealthSchema)
    .optional()
    .openapi({ description: 'External dependency health statuses' }),
});

/** Flattened for OpenAPI: one level of nested dependencies, no recursion. */
export const workerHealthOpenApiSchema = baseWorkerHealthSchema
  .extend({
    dependencies: z
      .array(baseWorkerHealthSchema)
      .optional()
      .openapi({ description: 'Nested worker dependencies (1 level deep in docs)' }),
  })
  .openapi('WorkerHealth');

// `z.lazy()` cannot be emitted to OpenAPI, so this schema is for runtime validation only.
export const workerHealthSchema: z.ZodType<WorkerHealth> = baseWorkerHealthSchema.extend({
  dependencies: z.lazy(() => z.array(workerHealthSchema)).optional(),
});

/**
 * Query parameters for health endpoint
 */
export const healthQuerySchema = z
  .object({
    depth: z.enum(['shallow', 'deep']).optional().default('shallow').openapi({
      description: 'Check depth - shallow (this worker) or deep (include dependencies)',
    }),
    includeExternal: z
      .enum(['true', 'false'])
      .optional()
      .default('false')
      .openapi({ description: 'Include external dependency health checks' }),
  })
  .openapi('HealthQuery');

/**
 * Complete health check response for individual workers.
 * Uses workerHealthOpenApiSchema for OpenAPI documentation compatibility.
 */
export const healthResponseSchema = z
  .object({
    status: healthStatusSchema,
    workerId: z.string().openapi({ description: 'Worker identifier' }),
    version: z.string().optional().openapi({ description: 'Worker version' }),
    timestamp: z.string().openapi({ description: 'ISO 8601 timestamp' }),
    responseTimeMs: z.number().openapi({ description: 'Total response time in milliseconds' }),
    dependencies: z
      .array(workerHealthOpenApiSchema)
      .optional()
      .openapi({ description: 'Downstream worker health (when depth=deep)' }),
    externalDependencies: z
      .array(externalDependencyHealthSchema)
      .optional()
      .openapi({ description: 'External API health (when includeExternal=true)' }),
  })
  .openapi('HealthResponse');
export type HealthResponse = z.infer<typeof healthResponseSchema>;

/**
 * Summary counts for aggregate health response
 */
export const healthSummarySchema = z
  .object({
    healthy: z.number().openapi({ description: 'Count of healthy services' }),
    degraded: z.number().openapi({ description: 'Count of degraded services' }),
    unhealthy: z.number().openapi({ description: 'Count of unhealthy services' }),
    total: z.number().openapi({ description: 'Total service count' }),
  })
  .openapi('HealthSummary');

/**
 * Aggregate health across all services (the gateway's `/health`).
 * Uses workerHealthOpenApiSchema for OpenAPI documentation compatibility.
 */
export const aggregateHealthResponseSchema = z
  .object({
    status: healthStatusSchema,
    timestamp: z.string().openapi({ description: 'ISO 8601 timestamp' }),
    totalResponseTimeMs: z
      .number()
      .openapi({ description: 'Total time to check all services in milliseconds' }),
    services: z
      .record(z.string(), workerHealthOpenApiSchema)
      .openapi({ description: 'Health status by service name' }),
    summary: healthSummarySchema,
  })
  .openapi('AggregateHealthResponse');
export type AggregateHealthResponse = z.infer<typeof aggregateHealthResponseSchema>;
