/** Validates the identity that crosses a service binding: `X-User-Context` is unsigned JSON. */
// Passthrough, so a newer field never breaks an older downstream; shape is all this checks.

import { z } from 'zod';

/** Shape only: an empty `email` is valid; the owner gates reject `''` as policy. */
export const userContextSchema = z
  .object({
    userId: z.string().min(1),
    email: z.string(),
    permissions: z.array(z.string()),
    authenticatedAt: z.string().nullish(),
  })
  .passthrough();
