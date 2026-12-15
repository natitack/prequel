/**
 * Enforces `product.routeGroups`, mounted once in src/index.ts. An unclassified first segment
 * is denied as `c.notFound()`. test/middleware/route-group.test.ts is the exhaustiveness oracle.
 */

import { createMiddleware } from 'hono/factory';
import type { RouteGroup } from '@workers/product-manifest';
import type { Env, AppVariables } from '../env.js';

/** First path segment to route group, pinned against `ROUTE_GROUPS` by the exhaustiveness test. */
export const PATH_SEGMENT_GROUP = {
  preferences: 'preferences',
  invitations: 'invitations',
  notes: 'notes',
} as const satisfies Record<string, RouteGroup>;

const SEGMENT_INDEX: ReadonlyMap<string, RouteGroup> = new Map(Object.entries(PATH_SEGMENT_GROUP));

export const UNGATED_SEGMENTS: ReadonlySet<string> = new Set([
  '',
  'config',
  'auth',
  'debug',
  'client-errors',
  // A gated `/health` fails deploys: wait-for-healthy polls it on every product origin.
  'health',
]);

export type RouteGroupVerdict =
  | { kind: 'ungated' }
  | { kind: 'gated'; group: RouteGroup }
  | { kind: 'unclassified'; segment: string };

/** The raw first segment: lower-casing or decoding it would let the gate and router disagree. */
function firstSegment(path: string): string {
  let start = 0;
  while (start < path.length && path[start] === '/') start++;
  const end = path.indexOf('/', start);
  return end === -1 ? path.slice(start) : path.slice(start, end);
}

export function classifyPath(path: string): RouteGroupVerdict {
  const segment = firstSegment(path);
  if (UNGATED_SEGMENTS.has(segment)) return { kind: 'ungated' };
  const group = SEGMENT_INDEX.get(segment);
  if (group) return { kind: 'gated', group };
  return { kind: 'unclassified', segment };
}

export function requireRouteGroup() {
  return createMiddleware<{ Bindings: Env; Variables: AppVariables }>(async (c, next) => {
    const verdict = classifyPath(c.req.path);
    if (verdict.kind === 'ungated') return next();
    if (verdict.kind === 'unclassified') return c.notFound();
    if (!c.var.product.routeGroups.includes(verdict.group)) return c.notFound();
    return next();
  });
}
