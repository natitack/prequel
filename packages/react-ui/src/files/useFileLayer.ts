// What the reader opens in Files is a history entry, so back closes it first (README invariants).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';

const MARK = '__files';

export interface FileHistory {
  state: () => unknown;
  /** Adds an entry at the current address. */
  push: (state: Record<string, unknown>) => void;
  back: () => void;
  /** After each move, a `popstate` or a push: the state landed on, and how far (back < 0). */
  subscribe: (onMove: (state: unknown, delta: number) => void) => () => void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function heldIn(state: unknown, scope: string): readonly string[] {
  const marks = isRecord(state) ? state[MARK] : undefined;
  const held = isRecord(marks) ? marks[scope] : undefined;
  return Array.isArray(held) ? held.filter((item): item is string => typeof item === 'string') : [];
}

export interface FileLayerOptions {
  /** `null` keeps no entries. */
  history: FileHistory | null;
  /** One per layer on the page, and the same after a remount. */
  scope: string;
  stillExists: (item: string) => boolean;
  /** Closes what the entries left opened, answering whether that changed what is shown. */
  onBack: (items: readonly string[]) => boolean;
  onForward: (items: readonly string[]) => void;
}

export interface FileLayer {
  enter: (item: string) => void;
  /** Takes back the current entry, when this layer added it, for `item` if given. */
  leave: (item?: string) => void;
}

/** A move is read off the entry landed on against the one left; only a reader's press pushes. */
export function useFileLayer({ history, scope, ...handlers }: FileLayerOptions): FileLayer {
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  const here = useRef<readonly string[]>([]);
  const addedHere = useRef<string | null>(null);
  const ownBacks = useRef(0);
  const sawForeignPush = useRef(false);

  useEffect(() => {
    if (history === null) return;
    here.current = heldIn(history.state(), scope);
    addedHere.current = null;
    ownBacks.current = 0;
    sawForeignPush.current = false;
    return history.subscribe((state, delta) => {
      const was = here.current;
      const now = heldIn(state, scope);
      here.current = now;
      if (delta < 0) {
        // After a foreign push the marks on the landed entry are inherited, not this layer's.
        addedHere.current = sawForeignPush.current ? null : (now.at(-1) ?? null);
        sawForeignPush.current = false;
        if (ownBacks.current > 0) {
          ownBacks.current -= 1;
          return;
        }
        const left = was.filter((item) => !now.includes(item));
        if (left.length > 0 && !latest.current.onBack(left)) history.back();
        return;
      }
      if (!(delta > 0)) return;
      const reached = now.filter((item) => !was.includes(item));
      if (reached.length === 0) {
        addedHere.current = null;
        sawForeignPush.current = true;
        return;
      }
      if (reached.every((item) => latest.current.stillExists(item))) {
        sawForeignPush.current = false;
        addedHere.current = reached.at(-1) ?? null;
        latest.current.onForward(reached);
        return;
      }
      ownBacks.current += 1;
      history.back();
    });
  }, [history, scope]);

  const enter = useCallback(
    (item: string) => {
      if (history === null) return;
      const current = history.state();
      const held = heldIn(current, scope);
      if (held.includes(item)) return;
      const next = [...held, item];
      const marks = isRecord(current) && isRecord(current[MARK]) ? current[MARK] : {};
      // Set first: the push reports itself, and must read as nothing reached.
      here.current = next;
      history.push({ ...(isRecord(current) ? current : {}), [MARK]: { ...marks, [scope]: next } });
      addedHere.current = item;
    },
    [history, scope]
  );

  const leave = useCallback(
    (item?: string) => {
      if (history === null || addedHere.current === null) return;
      if (item !== undefined && item !== addedHere.current) return;
      addedHere.current = null;
      ownBacks.current += 1;
      history.back();
    },
    [history]
  );

  return useMemo(() => ({ enter, leave }), [enter, leave]);
}
