/** A browser's state, held by the caller so two views of one tree stay at the same place. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { foldersAbove, type FileSort } from './model';
import { useFileLayer, type FileHistory } from './useFileLayer';

export type FileView = 'grid' | 'list';

export interface FileBrowserState {
  folder: string;
  setFolder: (folder: string) => void;
  query: string;
  setQuery: (query: string) => void;
  sort: FileSort;
  setSort: (sort: FileSort) => void;
  /** `null` until chosen: the browser then draws rows. */
  view: FileView | null;
  setView: (view: FileView) => void;
}

interface Remembered {
  sort?: FileSort;
  view?: FileView;
}

function recall(key: string | undefined): Remembered {
  if (key === undefined) return {};
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return typeof stored === 'object' && stored !== null ? (stored as Remembered) : {};
  } catch {
    return {};
  }
}

function remember(key: string | undefined, value: Remembered): void {
  if (key === undefined) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private windows refuse storage: the choice then lasts the page.
  }
}

interface Place {
  scope: string;
  folder: string;
  query: string;
}

/**
 * `storageKey` keeps the sort and view for next time. The folder and search belong to `scope`, a
 * tree's identity: another scope starts at the top with no search. The setters keep their
 * identity across scopes.
 */
export function useFileBrowserState(storageKey?: string, scope = ''): FileBrowserState {
  const [initial] = useState(() => recall(storageKey));
  const [place, setPlace] = useState<Place>({ scope, folder: '', query: '' });
  const here = place.scope === scope ? place : { scope, folder: '', query: '' };
  // Read by the setters, so a passive effect after a scope change already writes to the new one.
  const scopeNow = useRef(scope);
  useLayoutEffect(() => {
    scopeNow.current = scope;
  }, [scope]);
  const [sort, setSortState] = useState<FileSort>(initial.sort ?? 'newest');
  const [view, setViewState] = useState<FileView | null>(initial.view ?? null);
  const setFolder = useCallback((folder: string) => {
    setPlace({ scope: scopeNow.current, folder, query: '' });
  }, []);
  const setQuery = useCallback((query: string) => {
    setPlace((current) => {
      const at = scopeNow.current;
      return { scope: at, folder: current.scope === at ? current.folder : '', query };
    });
  }, []);
  const setSort = useCallback(
    (next: FileSort) => {
      setSortState(next);
      remember(storageKey, { sort: next, view: view ?? undefined });
    },
    [storageKey, view]
  );
  const setView = useCallback(
    (next: FileView) => {
      setViewState(next);
      remember(storageKey, { sort, view: next });
    },
    [storageKey, sort]
  );
  return {
    folder: here.folder,
    setFolder,
    query: here.query,
    setQuery,
    sort,
    setSort,
    view,
    setView,
  };
}

export interface FileTreeState {
  /** The folders drawn open. */
  open: ReadonlySet<string>;
  toggle: (folder: string) => void;
  /** Opens `folder` and every folder above it. */
  openFolder: (folder: string) => void;
  closeFolder: (folder: string) => void;
  /** Opens every folder above `path`, so its row is drawn. */
  openTo: (path: string) => void;
  closeAll: () => void;
  query: string;
  setQuery: (query: string) => void;
  /**
   * Told by the tree drawn from this state which folders it holds, and `null` once none is drawn:
   * forward opens only a folder still held, and back passes over one not on screen.
   */
  hold?: (has: ((folder: string) => boolean) | null) => void;
}

/** Trees remembered, and folders each: past these the oldest go. */
const TREES_KEPT = 30;
const OPEN_KEPT = 300;

function recallOpen(key: string | undefined, scope: string): ReadonlySet<string> {
  if (key === undefined) return new Set();
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    const held: unknown =
      typeof stored === 'object' && stored !== null
        ? (stored as Record<string, unknown>)[scope]
        : undefined;
    return new Set(Array.isArray(held) ? held.filter((path) => typeof path === 'string') : []);
  } catch {
    return new Set();
  }
}

function rememberOpen(key: string | undefined, scope: string, open: ReadonlySet<string>): void {
  if (key === undefined) return;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    const trees =
      typeof stored === 'object' && stored !== null
        ? { ...(stored as Record<string, unknown>) }
        : {};
    // Deleted and set again, so this tree is the newest and the oldest is the one to go.
    delete trees[scope];
    if (open.size > 0) trees[scope] = [...open].slice(-OPEN_KEPT);
    const scopes = Object.keys(trees);
    for (const old of scopes.slice(0, Math.max(scopes.length - TREES_KEPT, 0))) delete trees[old];
    localStorage.setItem(key, JSON.stringify(trees));
  } catch {
    // Private windows refuse storage: the open folders then last the page.
  }
}

interface TreePlace {
  scope: string;
  open: ReadonlySet<string>;
  query: string;
}

/**
 * The folders a tree draws open, kept under `storageKey` per `scope`, a tree's identity, so each
 * opens as it was left. The search belongs to the scope too, but is not kept. The setters keep
 * their identity across scopes.
 *
 * With `history`, each folder the reader opens by a press is an entry: back closes it, and forward
 * opens it again while the tree still holds it.
 */
export function useFileTreeState(
  storageKey?: string,
  scope = '',
  history: FileHistory | null = null
): FileTreeState {
  const [place, setPlace] = useState<TreePlace>(() => ({
    scope,
    open: recallOpen(storageKey, scope),
    query: '',
  }));
  const here =
    place.scope === scope ? place : { scope, open: recallOpen(storageKey, scope), query: '' };
  if (place.scope !== scope) setPlace(here);
  // Read by the setters, so a passive effect after a scope change already writes to the new one.
  const scopeNow = useRef(scope);
  useLayoutEffect(() => {
    scopeNow.current = scope;
  }, [scope]);
  useEffect(() => {
    rememberOpen(storageKey, here.scope, here.open);
  }, [storageKey, here.scope, here.open]);
  // The place a setter changes: the scope's now, which a stale render may not have reached yet.
  const placeNow = useCallback(
    (current: TreePlace): TreePlace => {
      const at = scopeNow.current;
      return current.scope === at
        ? current
        : { scope: at, open: recallOpen(storageKey, at), query: '' };
    },
    [storageKey]
  );
  const change = useCallback(
    (next: (open: Set<string>) => void) => {
      setPlace((current) => {
        const base = placeNow(current);
        const open = new Set(base.open);
        next(open);
        return { ...base, open };
      });
    },
    [placeNow]
  );
  const openFolder = useCallback(
    (folder: string) =>
      change((open) => {
        for (const above of [...foldersAbove(folder), folder]) if (above !== '') open.add(above);
      }),
    [change]
  );
  const closeFolders = useCallback(
    (folders: readonly string[]) =>
      change((open) => {
        for (const folder of folders) open.delete(folder);
      }),
    [change]
  );
  // Read outside a render: by the layer's handlers, and by setters that keep their identity.
  const openNow = useRef(here.open);
  useLayoutEffect(() => {
    openNow.current = here.open;
  });
  const held = useRef<((folder: string) => boolean) | null>(null);
  const hold = useCallback((has: ((folder: string) => boolean) | null) => {
    held.current = has;
  }, []);
  const layer = useFileLayer({
    history,
    scope: `tree:${storageKey ?? ''}:${scope}`,
    stillExists: (folder) => held.current?.(folder) ?? false,
    onBack: (folders) => {
      const has = held.current;
      const shown = folders.some((folder) => openNow.current.has(folder) && has?.(folder) === true);
      closeFolders(folders);
      return shown;
    },
    onForward: (folders) => {
      for (const folder of folders) openFolder(folder);
    },
  });
  const layerNow = useRef(layer);
  useLayoutEffect(() => {
    layerNow.current = layer;
  });
  const toggle = useCallback(
    (folder: string) => {
      const opening = !openNow.current.has(folder);
      change((open) => {
        if (!open.delete(folder)) open.add(folder);
      });
      if (opening) layerNow.current.enter(folder);
      else layerNow.current.leave(folder);
    },
    [change]
  );
  const closeFolder = useCallback(
    (folder: string) => {
      closeFolders([folder]);
      layerNow.current.leave(folder);
    },
    [closeFolders]
  );
  const openTo = useCallback(
    (path: string) =>
      change((open) => {
        for (const above of foldersAbove(path)) open.add(above);
      }),
    [change]
  );
  const closeAll = useCallback(() => change((open) => open.clear()), [change]);
  const setQuery = useCallback(
    (query: string) => setPlace((current) => ({ ...placeNow(current), query })),
    [placeNow]
  );
  return {
    open: here.open,
    toggle,
    openFolder,
    closeFolder,
    openTo,
    closeAll,
    query: here.query,
    setQuery,
    hold,
  };
}

export interface FileSelection {
  selected: ReadonlySet<string>;
  selecting: boolean;
  toggle: (path: string) => void;
  /** Selects every path from the last one touched to this one, in the order given. */
  extendTo: (path: string, order: readonly string[]) => void;
  selectAll: (paths: readonly string[]) => void;
  clear: () => void;
}

export function useFileSelection(present: readonly string[]): FileSelection {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const anchor = useRef<string | null>(null);
  // A file deleted or moved away leaves the selection with it.
  const selected = useMemo(() => {
    if (picked.size === 0) return picked;
    const here = new Set(present);
    return new Set([...picked].filter((path) => here.has(path)));
  }, [picked, present]);
  const toggle = useCallback((path: string) => {
    anchor.current = path;
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  }, []);
  const extendTo = useCallback((path: string, order: readonly string[]) => {
    const from = anchor.current === null ? -1 : order.indexOf(anchor.current);
    const to = order.indexOf(path);
    anchor.current = path;
    if (to === -1) return;
    const start = from === -1 ? to : Math.min(from, to);
    const end = from === -1 ? to : Math.max(from, to);
    setPicked((current) => new Set([...current, ...order.slice(start, end + 1)]));
  }, []);
  const selectAll = useCallback((paths: readonly string[]) => setPicked(new Set(paths)), []);
  const clear = useCallback(() => {
    anchor.current = null;
    setPicked(new Set());
  }, []);
  return { selected, selecting: selected.size > 0, toggle, extendTo, selectAll, clear };
}

/** The element whose scrolling moves `node`, which an observer needs as its root for a margin. */
function scrollerOf(node: Element): Element | null {
  for (let at = node.parentElement; at !== null; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (overflowY === 'auto' || overflowY === 'scroll') return at;
  }
  return null;
}

/** Calls `onNear` whenever `node` comes within `margin` of being seen. */
export function useNearScreen(node: Element | null, onNear: () => void, margin = '400px'): void {
  const latest = useRef(onNear);
  useEffect(() => {
    latest.current = onNear;
  });
  useEffect(() => {
    if (node === null || typeof IntersectionObserver !== 'function') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) latest.current();
      },
      { root: scrollerOf(node), rootMargin: margin }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, margin]);
}

export const FILE_CHUNK = 30;

export interface ShownFiles<T> {
  shown: readonly T[];
  /** How many are held back. */
  rest: number;
  showMore: () => void;
}

/**
 * The start of a long list, growing as it nears the screen, so a folder of thousands costs what
 * a screenful does until someone scrolls. `listKey` starts over: another folder, another order.
 * `atLeast` grows it in whole chunks to show that many, and it stays grown when that falls.
 */
export function useShownFiles<T>(items: readonly T[], listKey: string, atLeast = 0): ShownFiles<T> {
  const [shownFor, setShownFor] = useState({ key: listKey, count: FILE_CHUNK });
  const held = shownFor.key === listKey ? shownFor.count : FILE_CHUNK;
  const count = atLeast > held ? Math.ceil(atLeast / FILE_CHUNK) * FILE_CHUNK : held;
  if (count !== held) setShownFor({ key: listKey, count });
  const showMore = useCallback(() => {
    setShownFor((current) => ({
      key: listKey,
      count: (current.key === listKey ? current.count : FILE_CHUNK) + FILE_CHUNK,
    }));
  }, [listKey]);
  return {
    shown: items.slice(0, count),
    rest: Math.max(items.length - count, 0),
    showMore,
  };
}

/** Pictures an SVG has become, by URL, so a folder shown again fetches nothing. */
const drawnVectors = new Map<string, string>();
const VECTORS_KEPT = 500;
const VECTOR_MAX_BYTES = 256 * 1024;

function keepVector(url: string, drawn: string): void {
  drawnVectors.set(url, drawn);
  if (drawnVectors.size <= VECTORS_KEPT) return;
  const oldest = drawnVectors.keys().next().value;
  if (oldest === undefined) return;
  const stale = drawnVectors.get(oldest);
  drawnVectors.delete(oldest);
  if (stale !== undefined) URL.revokeObjectURL(stale);
}

/**
 * An SVG file as a picture. A server sends one as an attachment so it never runs as a page, so it
 * is fetched and shown from a `blob:` URL in an `<img>`, where an SVG runs no script and loads
 * nothing else. Fetched once it nears the screen. `null` until then, and for one too large or
 * unreadable.
 */
export function useVectorPicture(url: string | undefined, node: Element | null): string | null {
  const [loaded, setLoaded] = useState<{ url: string; src: string } | null>(null);
  const asked = useRef<string | null>(null);
  useNearScreen(node, () => {
    if (url === undefined || asked.current === url) return;
    asked.current = url;
    const held = drawnVectors.get(url);
    if (held !== undefined) {
      setLoaded({ url, src: held });
      return;
    }
    void fetch(url, { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) return;
        const text = await response.text();
        if (text.length > VECTOR_MAX_BYTES) return;
        const src = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
        keepVector(url, src);
        setLoaded({ url, src });
      })
      .catch(() => undefined);
  });
  return loaded?.url === url ? (loaded?.src ?? null) : null;
}
