/** The string secrets the gateway refuses to boot without, checked by `envValidator`. */

import { z } from 'zod';

export const gatewayEnvSchema = z
  .object({
    GATEWAY_SECRET: z.string().min(1),
    ENVIRONMENT: z.string().min(1),
    EMAIL_FROM: z.string().min(1).optional(),
    // Required everywhere but `local`, where test-login uses a fixed secret.
    BETTER_AUTH_SECRET: z.string().min(1).optional(),
    // Optional so a missing owner list fails sign-in closed, not the boot. A comma-separated
    // list, so not `.email()`.
    NOTES_OWNER_EMAILS: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.ENVIRONMENT !== 'local' && env.BETTER_AUTH_SECRET === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['BETTER_AUTH_SECRET'],
        message: 'required when ENVIRONMENT is not local',
      });
    }
  });
