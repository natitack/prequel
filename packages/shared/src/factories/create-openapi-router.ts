/**
 * Creates the OpenAPI-enabled router with the app's validation defaults.
 */

import { OpenAPIHono } from '@hono/zod-openapi';

/** Returns a 422 with the Zod error details. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const openApiValidationHook = (result: { success: boolean; error?: any }, c: any) => {
  if (!result.success) {
    return c.json(
      {
        success: false,
        error: {
          name: result.error?.name || 'ValidationError',
          issues: result.error?.issues || [],
        },
      },
      422
    );
  }
};

export function createOpenApiRouter<
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  Bindings extends {} = {},
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  Variables extends {} = {},
>() {
  return new OpenAPIHono<{ Bindings: Bindings; Variables: Variables }>({
    // Relaxed route matching: /hello and /hello/ are the same
    strict: false,
    // Default validation error hook (can be overridden per route)
    defaultHook: openApiValidationHook,
  });
}
