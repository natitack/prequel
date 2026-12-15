/** `GET` and `PUT` the signed-in user's preferences, stored in `PREFERENCES_KV`. */

import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { userPreferencesSchema, DEFAULT_PREFERENCES } from '@workers/shared';
import { requireAuth } from '../middleware.js';
import type { Env, AppVariables } from '../env.js';
import { logger } from '../logger.js';

const preferences = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function getPreferencesKey(userId: string): string {
  return `prefs:${userId}`;
}

preferences.get('/', requireAuth(), async (c) => {
  const userContext = c.get('userContext');

  if (!userContext?.userId) {
    return c.json({ error: 'User ID not available' }, 401);
  }

  const key = getPreferencesKey(userContext.userId);
  const stored = await c.env.PREFERENCES_KV.get(key, 'json');

  if (!stored) {
    return c.json(DEFAULT_PREFERENCES);
  }

  // A v1 envelope is bumped to v2 so the outer schema accepts it; the schema's theme
  // preprocess then migrates `accentHue` to `primaryHue`.
  const migrated =
    typeof stored === 'object' &&
    stored !== null &&
    (stored as Record<string, unknown>).version === 1
      ? { ...(stored as Record<string, unknown>), version: 2 }
      : stored;

  const parsed = userPreferencesSchema.safeParse(migrated);
  if (!parsed.success) {
    logger.warn('invalid_stored_preferences', 'Invalid stored preferences, returning defaults', {
      validationErrors: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })),
    });
    return c.json(DEFAULT_PREFERENCES);
  }

  return c.json(parsed.data);
});

preferences.put('/', requireAuth(), zValidator('json', userPreferencesSchema), async (c) => {
  const userContext = c.get('userContext');

  if (!userContext?.userId) {
    return c.json({ error: 'User ID not available' }, 401);
  }

  const preferencesData = c.req.valid('json');
  const key = getPreferencesKey(userContext.userId);

  await c.env.PREFERENCES_KV.put(key, JSON.stringify(preferencesData));

  return c.json({ success: true, preferences: preferencesData });
});

export default preferences;
