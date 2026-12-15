/**
 * Better Auth client for the notes origin.
 *
 * Built from the shared `createAppAuthClient` factory; the gateway serves this
 * origin with host-only cookies against the notes realm's own auth database.
 */

import { createAppAuthClient } from '@workers/client-runtime';

export const authClient = createAppAuthClient();

export const { useSession } = authClient;
