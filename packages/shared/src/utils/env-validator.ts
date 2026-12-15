/** Validates `c.env` against a Zod schema on the first request, so a missing secret fails fast. */

import type { MiddlewareHandler } from 'hono';
import type { ZodObject, ZodRawShape } from 'zod';

export function envValidator<T extends ZodRawShape>(schema: ZodObject<T>): MiddlewareHandler {
  let validated = false;

  return async (c, next) => {
    if (!validated) {
      const result = schema.safeParse(c.env);
      if (!result.success) {
        const issues = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
        const message = [
          'Environment validation failed:',
          ...issues,
          '',
          'Check wrangler.toml bindings; locally, `pnpm run dev` writes each `.dev.vars`; deployed, `pnpm run deploy` sets every missing secret.',
        ].join('\n');

        // Logs keep the names; the response says only that the service is misconfigured.
        console.error(message);

        return c.text('Service misconfigured', 500);
      }
      validated = true;
    }
    await next();
  };
}
