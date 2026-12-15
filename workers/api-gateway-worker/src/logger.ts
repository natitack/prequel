/**
 * Shared structured logger for the API gateway worker.
 *
 * Import this single instance in route files instead of using console.error/warn directly.
 */
import { createLogger } from '@workers/shared';

export const logger = createLogger({ workerId: 'api-gateway-worker' });
