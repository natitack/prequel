/**
 * The files surface in the browser's history, over happy-dom's own `window.history`: a pop there
 * carries the state of the entry it lands on, as a browser's does. The history given to the hooks
 * numbers its entries the way a router's does, so a pop reads as a step back or forward.
 */
import { StrictMode, createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import {
  FileTree,
  useFileLayer,
  useFileTreeState,
  type FileHistory,
  type FileItem,
  type FileLayerOptions,
} from '../../src/files';

const INDEX = '__index';

/** `window.history` as an app's router keeps it: each entry numbered, each move reported. */
function browserHistory() {
  const indexOf = (state: unknown) =>
    typeof state === 'object' && state !== null && typeof Reflect.get(state, INDEX) === 'number'
      ? (Reflect.get(state, INDEX) as number)
      : 0;
  let at = indexOf(window.history.state);
  const listeners = new Set<(state: unknown, delta: number) => void>();
  const notify = (delta: number) => {
    for (const listener of listeners) listener(window.history.state, delta);
  };
  const onPop = () => {
    const next = indexOf(window.history.state);
    const delta = next - at;
    at = next;
    notify(delta);
  };
  window.addEventListener('popstate', onPop);
  const history = {
    state: () => window.history.state as unknown,
    push: vi.fn((state: Record<string, unknown>) => {
      at += 1;
      window.history.pushState({ ...state, [INDEX]: at }, '');
      notify(1);
    }),
    back: vi.fn(() => window.history.back()),
    subscribe: (listener: (state: unknown, delta: number) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** A push no layer made, as a route change is. */
    navigate: () => {
      at += 1;
      window.history.pushState({ [INDEX]: at }, '');
      notify(1);
    },
    destroy: () => window.removeEventListener('popstate', onPop),
  } satisfies FileHistory & Record<string, unknown>;
  return history;
}

type BrowserHistory = ReturnType<typeof browserHistory>;

let history: BrowserHistory;
/** How many entries the history holds past the test's own first. */
let base: number;
const added = () => window.history.length - base;

beforeEach(() => {
  // Another page's entry first, where a back past every layer's goes.
  window.history.pushState({ [INDEX]: -1 }, '');
  window.history.pushState({ [INDEX]: 0 }, '');
  base = window.history.length;
  history = browserHistory();
});

afterEach(() => history.destroy());

const back = () => act(() => window.history.back());
const forward = () => act(() => window.history.forward());

/** A layer over the history whose handlers are spies, every item still there unless told. */
function layer(options: Partial<FileLayerOptions> = {}) {
  const handlers = {
    stillExists: vi.fn((_item: string) => true),
    onBack: vi.fn((_items: readonly string[]) => true),
    onForward: vi.fn((_items: readonly string[]) => undefined),
  };
  const view = renderHook(() =>
    useFileLayer({ history, scope: 'viewer', ...handlers, ...options })
  );
  return { ...handlers, view, enter: (item: string) => act(() => view.result.current.enter(item)) };
}

describe('useFileLayer', () => {
  it('adds one entry for what the reader opens, and back closes it with no back of its own', () => {
    const viewer = layer();
    viewer.enter('notes.md');
    expect(added()).toBe(1);

    back();
    expect(viewer.onBack).toHaveBeenCalledExactlyOnceWith(['notes.md']);
    expect(history.back).not.toHaveBeenCalled();
    expect(window.history.state).toEqual({ [INDEX]: 0 });
  });

  it('keeps what the current entry holds, adding its own beside it', () => {
    window.history.replaceState({ [INDEX]: 0, thread: '7' }, '');
    const viewer = layer();
    viewer.enter('notes.md');
    expect(window.history.state).toMatchObject({ thread: '7', __files: { viewer: ['notes.md'] } });
  });

  it('takes its own entry back once when the reader closes what it opened, acting on none of that pop', () => {
    const viewer = layer();
    viewer.enter('notes.md');
    act(() => viewer.view.result.current.leave());
    expect(history.back).toHaveBeenCalledOnce();
    expect(viewer.onBack).not.toHaveBeenCalled();
    expect(window.history.state).toEqual({ [INDEX]: 0 });

    // The next back is the reader's again.
    viewer.enter('other.md');
    back();
    expect(viewer.onBack).toHaveBeenCalledExactlyOnceWith(['other.md']);
  });

  it('leaves alone an entry it did not add, or one it added for another item', () => {
    const viewer = layer();
    act(() => viewer.view.result.current.leave());
    viewer.enter('notes.md');
    act(() => viewer.view.result.current.leave('other.md'));
    act(() => history.navigate());
    act(() => viewer.view.result.current.leave('notes.md'));
    expect(history.back).not.toHaveBeenCalled();
  });

  it('opens again on forward what is still there', () => {
    const viewer = layer();
    viewer.enter('notes.md');
    back();
    forward();
    expect(viewer.onForward).toHaveBeenCalledExactlyOnceWith(['notes.md']);
    expect(history.back).not.toHaveBeenCalled();

    // Opened again, the reader's close takes the entry back as before.
    act(() => viewer.view.result.current.leave());
    expect(history.back).toHaveBeenCalledOnce();
    expect(window.history.state).toEqual({ [INDEX]: 0 });
  });

  it('opens nothing on forward onto an entry whose item is gone, and returns to the one before', () => {
    const viewer = layer();
    viewer.enter('notes.md');
    back();
    viewer.stillExists.mockReturnValue(false);
    forward();
    expect(viewer.stillExists).toHaveBeenCalledWith('notes.md');
    expect(viewer.onForward).not.toHaveBeenCalled();
    expect(history.back).toHaveBeenCalledOnce();
    // Back where it came from, and that back closed nothing.
    expect(window.history.state).toEqual({ [INDEX]: 0 });
    expect(viewer.onBack).toHaveBeenCalledOnce();
  });

  it('passes over on back an entry whose closing changed nothing shown, to the next that does', () => {
    const folders = layer({ scope: 'tree' });
    folders.enter('src');
    folders.enter('src/lib');
    expect(window.history.state).toMatchObject({ __files: { tree: ['src', 'src/lib'] } });
    folders.onBack.mockImplementation((items) => !items.includes('src/lib'));

    back();
    expect(folders.onBack.mock.calls).toEqual([[['src/lib']], [['src']]]);
    expect(history.back).toHaveBeenCalledOnce();
    expect(window.history.state).toEqual({ [INDEX]: 0 });
  });

  it('opens no entry for an item the current one already holds', () => {
    const folders = layer({ scope: 'tree' });
    folders.enter('src');
    folders.enter('src');
    expect(added()).toBe(1);
  });

  it('leaves alone a move that changes nothing it opened: a route change, another layer', () => {
    const viewer = layer();
    const other = layer({ scope: 'other' });
    viewer.enter('notes.md');
    other.enter('chart.png');
    back();
    expect(other.onBack).toHaveBeenCalledExactlyOnceWith(['chart.png']);
    expect(viewer.onBack).not.toHaveBeenCalled();

    act(() => history.navigate());
    back();
    forward();
    expect(viewer.onBack).not.toHaveBeenCalled();
    expect(viewer.onForward).not.toHaveBeenCalled();
    expect(other.onForward).not.toHaveBeenCalled();
    expect(history.back).not.toHaveBeenCalled();
  });

  it('keeps one listener under StrictMode, whose effects run twice', () => {
    const onBack = vi.fn(() => true);
    const { result } = renderHook(
      () =>
        useFileLayer({
          history,
          scope: 'viewer',
          stillExists: () => true,
          onBack,
          onForward: vi.fn(),
        }),
      {
        wrapper: ({ children }: { children: ReactNode }) =>
          createElement(StrictMode, null, children),
      }
    );
    act(() => result.current.enter('notes.md'));
    expect(added()).toBe(1);
    back();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('route change pushed while a viewer is open', () => {
    const folders = layer({ scope: 'tree' });
    const viewer = layer();
    folders.enter('src');
    viewer.enter('notes.md');

    // A route change pushes an entry between the two Files entries.
    act(() => history.navigate());
    back();
    expect(Reflect.get(window.history.state, INDEX)).toBe(2);

    // The tree mark on this entry was inherited across the route change, so leaving takes no back.
    act(() => folders.view.result.current.leave('src'));
    expect(Reflect.get(window.history.state, INDEX)).toBe(2);
    expect(viewer.onBack).not.toHaveBeenCalled();

    // The reader's next back lands on the tree entry, skipping nothing.
    back();
    expect(Reflect.get(window.history.state, INDEX)).toBe(1);
  });

  it('keeps no entries with no history', () => {
    const none = renderHook(() =>
      useFileLayer({
        history: null,
        scope: 'viewer',
        stillExists: () => true,
        onBack: () => true,
        onForward: () => undefined,
      })
    );
    act(() => none.result.current.enter('other.md'));
    act(() => none.result.current.leave());
    expect(added()).toBe(0);
    expect(history.back).not.toHaveBeenCalled();
  });
});

describe('useFileTreeState over a history', () => {
  /** The tree's state, with the folders a drawn tree holds. */
  function tree(held: readonly string[] | null = ['src', 'src/lib', 'docs']) {
    const view = renderHook(() => useFileTreeState(undefined, 'workspace', history));
    if (held !== null) act(() => view.result.current.hold?.((folder) => held.includes(folder)));
    return view;
  }
  const openOf = (view: ReturnType<typeof tree>) => [...view.result.current.open].sort();

  it('adds an entry for each folder the reader opens, and back closes them one at a time', () => {
    const view = tree();
    act(() => view.result.current.toggle('src'));
    act(() => view.result.current.toggle('src/lib'));
    expect(added()).toBe(2);

    back();
    expect(openOf(view)).toEqual(['src']);
    back();
    expect(openOf(view)).toEqual([]);
    expect(history.back).not.toHaveBeenCalled();
  });

  it('adds none for a folder opened another way than by the reader', () => {
    const view = tree();
    act(() => view.result.current.openFolder('src/lib'));
    act(() => view.result.current.openTo('docs/a.md'));
    expect(openOf(view)).toEqual(['docs', 'src', 'src/lib']);
    expect(added()).toBe(0);
  });

  it('takes the entry back when the reader closes the folder it opened, by a press or a key', () => {
    const view = tree();
    act(() => view.result.current.toggle('src'));
    act(() => view.result.current.toggle('src'));
    expect(history.back).toHaveBeenCalledOnce();
    act(() => view.result.current.toggle('docs'));
    act(() => view.result.current.closeFolder('docs'));
    expect(history.back).toHaveBeenCalledTimes(2);
    expect(window.history.state).toEqual({ [INDEX]: 0 });
    expect(openOf(view)).toEqual([]);
  });

  it('opens a folder again on forward, with the folders above it', () => {
    const view = tree();
    act(() => view.result.current.toggle('src'));
    act(() => view.result.current.toggle('src/lib'));
    back();
    back();
    forward();
    forward();
    expect(openOf(view)).toEqual(['src', 'src/lib']);
  });

  it('opens no folder deleted meanwhile on forward, landing on the nearest still there', () => {
    const held = ['src', 'src/lib'];
    const view = tree(held);
    act(() => view.result.current.toggle('src'));
    act(() => view.result.current.toggle('src/lib'));
    back();
    held.pop();
    forward();
    expect(openOf(view)).toEqual(['src']);
    expect(window.history.state).toMatchObject({ __files: { 'tree::workspace': ['src'] } });
  });

  it('passes over on back the folders of a tree not on screen', () => {
    const view = tree();
    act(() => view.result.current.toggle('src'));
    act(() => view.result.current.toggle('src/lib'));
    act(() => view.result.current.hold?.(null));

    back();
    expect(openOf(view)).toEqual([]);
    expect(history.back).toHaveBeenCalledTimes(2);
    expect(window.history.state).toEqual({ [INDEX]: -1 });
  });

  it('reads from the tree drawn which folders are still there', () => {
    const file = (path: string): FileItem => ({ path, size: 1, modTime: '2026-11-01T10:00:00Z' });
    function Tree({ files }: { files: readonly FileItem[] }) {
      const state = useFileTreeState(undefined, 'drawn', history);
      return createElement(FileTree<FileItem>, {
        files,
        state,
        label: 'Files',
        onOpen: () => undefined,
      });
    }
    const row = (name: string) => screen.queryByRole('treeitem', { name });
    const view = render(
      createElement(Tree, { files: [file('src/lib/util.py'), file('src/a.py')] })
    );
    fireEvent.click(row('src') as HTMLElement);
    fireEvent.click(row('lib') as HTMLElement);
    expect(added()).toBe(2);

    back();
    expect(row('lib')).toHaveAttribute('aria-expanded', 'false');
    view.rerender(createElement(Tree, { files: [file('src/a.py')] }));
    forward();
    expect(row('lib')).toBeNull();
    expect(row('src')).toHaveAttribute('aria-expanded', 'true');
    expect(window.history.state).toMatchObject({ __files: { 'tree::drawn': ['src'] } });
  });

  it('keeps its setters across another tree, writing entries under the one now shown', () => {
    let scope = 'one';
    const view = renderHook(() => useFileTreeState(undefined, scope, history));
    const { toggle } = view.result.current;
    scope = 'two';
    view.rerender();
    expect(view.result.current.toggle).toBe(toggle);
    act(() => view.result.current.toggle('src'));
    expect(window.history.state).toMatchObject({ __files: { 'tree::two': ['src'] } });
  });

  it('keeps no entries with no history', () => {
    const view = renderHook(() => useFileTreeState(undefined, 'workspace'));
    act(() => view.result.current.toggle('src'));
    expect([...view.result.current.open]).toEqual(['src']);
    expect(added()).toBe(0);
  });
});
