/**
 * The exhaustiveness oracle for `requireRouteGroup`: a mounted subtree with no classification fails
 * closed. The mount list comes from Hono's route table (`app.routes`), not src/index.ts.
 */

import { describe, it, expect } from 'vitest';
import { ROUTE_GROUPS } from '@workers/product-manifest';
import {
  PATH_SEGMENT_GROUP,
  UNGATED_SEGMENTS,
  classifyPath,
} from '../../src/middleware/route-group.js';
import gateway from '../../src/index.js';

/** Every top-level segment Hono has actually been told about. */
function registeredTopLevelSegments(): string[] {
  const table = (gateway as unknown as { routes: { path: string }[] }).routes;
  return [
    ...new Set(
      table
        .map((r) => r.path.split('/')[1] ?? '')
        // `*` is the global app.use('*', …) middleware chain, not a mount.
        .filter((s) => s !== '*')
    ),
  ];
}

describe('PATH_SEGMENT_GROUP <-> ROUTE_GROUPS', () => {
  it('every route group owns at least one path segment, and no segment invents one', () => {
    expect(new Set(Object.values(PATH_SEGMENT_GROUP))).toEqual(new Set(ROUTE_GROUPS));
  });
});

const probePath = (segment: string) => (segment === '' ? '/' : `/${segment}/probe`);

describe('every mounted top-level segment is classified', () => {
  it('classifies every registered segment (an unclassified mount is DEAD, by design)', () => {
    const unclassified = registeredTopLevelSegments().filter(
      (s) => classifyPath(probePath(s)).kind === 'unclassified'
    );
    expect(unclassified).toEqual([]);
  });

  it('has no dynamic top-level mount — a `:param` first segment cannot be classified', () => {
    expect(registeredTopLevelSegments().filter((s) => s.startsWith(':'))).toEqual([]);
  });

  it('classifies nothing it was not asked to (a classification whose mount was deleted)', () => {
    const registered = new Set(registeredTopLevelSegments());
    const declared = [...Object.keys(PATH_SEGMENT_GROUP), ...UNGATED_SEGMENTS];
    expect(declared.filter((s) => s !== '' && !registered.has(s))).toEqual([]);
  });
});

describe('classifyPath', () => {
  it.each([
    ['/', 'ungated'],
    ['', 'ungated'],
    ['/health', 'ungated'],
    ['/health/deep', 'ungated'],
    ['/auth/sign-in/magic-link', 'ungated'],
    ['/config', 'ungated'],
    ['/debug/flags', 'ungated'],
    ['/notes', 'gated'],
    ['/notes/abc', 'gated'],
    ['/preferences', 'gated'],
    ['/invitations/inv_1', 'gated'],
    // Leading-empty smuggling: `//notes/x` must not read as the root.
    ['//notes/abc', 'gated'],
    // Hono's matcher is case-sensitive and sees the raw path; the gate must agree with it.
    ['/Notes/abc', 'unclassified'],
    ['/no%74es/x', 'unclassified'],
    // No prefix matching: a segment is the whole segment.
    ['/notesx/y', 'unclassified'],
    ['/definitely-not-mounted', 'unclassified'],
  ])('%s -> %s', (path, kind) => {
    expect(classifyPath(path).kind).toBe(kind);
  });

  it('names the group a gated path belongs to', () => {
    expect(classifyPath('/notes/abc')).toEqual({ kind: 'gated', group: 'notes' });
    expect(classifyPath('/invitations')).toEqual({ kind: 'gated', group: 'invitations' });
  });

  it('is prototype-safe — an inherited Object key is not a route group', () => {
    expect(classifyPath('/constructor/x').kind).toBe('unclassified');
    expect(classifyPath('/__proto__/x').kind).toBe('unclassified');
  });
});
