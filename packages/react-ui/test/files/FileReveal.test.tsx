import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Menu } from '../../src';
import {
  FILE_CHUNK,
  FileBrowser,
  FileRow,
  FileTile,
  useFileBrowserState,
  type FileBrowserProps,
  type FileItem,
} from '../../src/files';

const NOW = Date.parse('2026-11-01T12:00:00Z');

const at = (minute: number) => `2026-11-01T10:${String(minute).padStart(2, '0')}:00Z`;

const file = (path: string, modTime = at(0)): FileItem => ({ path, size: 1000, modTime });

function Browser({
  storageKey,
  ...props
}: Partial<FileBrowserProps<FileItem>> & { files: readonly FileItem[]; storageKey?: string }) {
  const state = useFileBrowserState(storageKey);
  return <FileBrowser state={state} now={NOW} onOpen={() => undefined} {...props} />;
}

const selectable = {
  renderSelectionActions: (chosen: readonly FileItem[], clear: () => void) => (
    <button type="button" onClick={clear}>
      Delete {chosen.length}
    </button>
  ),
};

const revealed = () => document.querySelector<HTMLElement>('[data-revealed]');
const list = () => screen.getByRole('list', { name: 'Files' });

const files = [
  file('notes.md', at(1)),
  file('kawaii/png/a.png', at(2)),
  file('kawaii/png/b.png', at(3)),
  file('kawaii/c.png', at(4)),
];

describe('a reveal', () => {
  let scrolled: MockInstance<HTMLElement['scrollIntoView']>;
  beforeEach(() => {
    scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('opens at the file’s folder, highlights it, scrolls it to the middle and focuses it', () => {
    render(<Browser files={files} openAt={{ path: 'kawaii/png/a.png' }} {...selectable} />);
    const open = screen.getByRole('button', { name: 'Open a.png' });
    const row = revealed();
    expect(row).not.toBeNull();
    expect(row).toContainElement(open);
    expect(open).toHaveAttribute('data-autofocus');
    expect(scrolled).toHaveBeenCalledWith({ block: 'center' });
    expect(scrolled.mock.contexts.at(-1)).toBe(row);
    expect(open).toHaveFocus();
  });

  it('selects nothing, so a tap opens the file', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(
      <Browser
        files={files}
        openAt={{ path: 'kawaii/png/a.png' }}
        onOpen={onOpen}
        {...selectable}
      />
    );
    expect(screen.getByRole('checkbox', { name: 'Select a.png' })).not.toBeChecked();
    expect(screen.queryByRole('group', { name: 'Selection' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Open a.png' }));
    expect(onOpen).toHaveBeenCalledOnce();
    expect((onOpen.mock.calls[0] as [FileItem])[0].path).toBe('kawaii/png/a.png');
  });

  it('reaches a file past the first screenful', () => {
    // Newest first: `000` is the newest, so `045` is past the first chunk.
    const many = Array.from({ length: FILE_CHUNK * 2 }, (_, n) =>
      file(`a/${String(n).padStart(3, '0')}.png`, at(59 - n))
    );
    render(<Browser files={many} openAt={{ path: 'a/045.png' }} />);
    const open = screen.getByRole('button', { name: 'Open 045.png' });
    expect(revealed()).toContainElement(open);
    expect(open).toHaveFocus();
    expect(within(list()).getAllByRole('listitem')).toHaveLength(FILE_CHUNK * 2);
  });

  it('keeps the list long enough once the highlight goes', () => {
    vi.useFakeTimers();
    const many = Array.from({ length: FILE_CHUNK + 5 }, (_, n) =>
      file(`a/${String(n).padStart(3, '0')}.png`, at(59 - n))
    );
    render(<Browser files={many} openAt={{ path: 'a/033.png' }} />);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(revealed()).toBeNull();
    expect(screen.getByRole('button', { name: 'Open 033.png' })).toBeInTheDocument();
  });

  it('reveals a tile in a grid', () => {
    localStorage.setItem('reveal-grid', JSON.stringify({ view: 'grid' }));
    render(
      <Browser files={files} storageKey="reveal-grid" openAt={{ path: 'kawaii/png/b.png' }} />
    );
    const open = screen.getByRole('button', { name: 'Open b.png' });
    expect(revealed()).toContainElement(open);
    expect(revealed()?.closest('li')?.parentElement).toBe(list());
    expect(open).toHaveFocus();
  });

  it('lets the highlight go after a while', () => {
    vi.useFakeTimers();
    render(<Browser files={files} openAt={{ path: 'kawaii/png/a.png' }} />);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(revealed()).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(revealed()).toBeNull();
  });

  it('lets the highlight go on the next key or press inside the browser', () => {
    const { unmount } = render(<Browser files={files} openAt={{ path: 'kawaii/png/a.png' }} />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Open a.png' }), { key: 'ArrowDown' });
    expect(revealed()).toBeNull();
    unmount();

    render(<Browser files={files} openAt={{ path: 'kawaii/png/a.png' }} />);
    fireEvent.pointerDown(screen.getByRole('searchbox', { name: 'Search files' }));
    expect(revealed()).toBeNull();
  });

  it('keeps the highlight through a key or press outside the browser', () => {
    render(
      <>
        <button type="button">Elsewhere</button>
        <Browser files={files} openAt={{ path: 'kawaii/png/a.png' }} />
      </>
    );
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Elsewhere' }), { key: 'Tab' });
    expect(revealed()).not.toBeNull();
  });

  it('lets the highlight go in another folder, and does not bring it back', async () => {
    const user = userEvent.setup();
    render(<Browser files={files} openAt={{ path: 'kawaii/png/a.png' }} />);
    const crumbs = () => screen.getByRole('navigation', { name: 'Folder' });
    await user.click(within(crumbs()).getByText('kawaii'));
    expect(revealed()).toBeNull();
    await user.click(screen.getByRole('button', { name: /^png/ }));
    expect(screen.getByRole('button', { name: 'Open a.png' })).toBeInTheDocument();
    expect(revealed()).toBeNull();
  });

  it('reveals once, though the caller makes its `setFolder` anew each render', () => {
    function Wrapped(props: { files: readonly FileItem[]; openAt: { path: string } }) {
      const state = useFileBrowserState();
      return (
        <FileBrowser
          state={{ ...state, setFolder: (folder) => state.setFolder(folder) }}
          now={NOW}
          onOpen={() => undefined}
          {...props}
        />
      );
    }
    render(<Wrapped files={files} openAt={{ path: 'kawaii/png/a.png' }} />);
    expect(revealed()).not.toBeNull();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Open a.png' }), { key: 'x' });
    expect(revealed()).toBeNull();
  });

  it('highlights again on a fresh ask', () => {
    const { rerender } = render(
      <Browser files={files} openAt={{ path: 'kawaii/png/a.png', nonce: 1 }} />
    );
    fireEvent.keyDown(screen.getByRole('button', { name: 'Open a.png' }), { key: 'x' });
    expect(revealed()).toBeNull();
    rerender(<Browser files={files} openAt={{ path: 'kawaii/png/a.png', nonce: 2 }} />);
    expect(revealed()).toContainElement(screen.getByRole('button', { name: 'Open a.png' }));
  });
});

describe('selecting from a file’s menu', () => {
  it('starts every file’s menu with Select, when a selection can be acted on', async () => {
    const user = userEvent.setup();
    render(
      <Browser
        files={files}
        renderActions={() => <Menu.Item>Download</Menu.Item>}
        {...selectable}
      />
    );
    await user.click(within(list()).getByRole('button', { name: 'Actions for notes.md' }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Select', 'Download']);

    await user.click(items[0]);
    const bar = screen.getByRole('group', { name: 'Selection' });
    expect(within(bar).getByText('1 file selected')).toBeInTheDocument();
    const picked = screen.getByRole('button', { name: 'Select notes.md' });
    expect(picked).toHaveAttribute('aria-pressed', 'true');
    expect(picked).toHaveFocus();
  });

  it('offers a menu of Select alone for files with no actions of their own', async () => {
    const user = userEvent.setup();
    render(<Browser files={files} {...selectable} />);
    await user.click(within(list()).getByRole('button', { name: 'Actions for notes.md' }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Select']);
  });

  it('offers no Select with nothing to do with a selection', async () => {
    const user = userEvent.setup();
    render(<Browser files={files} renderActions={() => <Menu.Item>Download</Menu.Item>} />);
    await user.click(within(list()).getByRole('button', { name: 'Actions for notes.md' }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Download']);
  });
});

describe('while selecting', () => {
  it('puts the selection bar in place of the folder path and the folders', async () => {
    const user = userEvent.setup();
    render(<Browser files={files} {...selectable} />);
    await user.click(screen.getByRole('button', { name: /^kawaii/ }));
    expect(screen.getByRole('navigation', { name: 'Folder' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^png/ })).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Select c.png' }));
    expect(screen.getByRole('group', { name: 'Selection' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Folder' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^png/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Cancel selection' }));
    expect(screen.getByRole('navigation', { name: 'Folder' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^png/ })).toBeInTheDocument();
  });
});

describe('a browser’s place, per scope', () => {
  afterEach(() => localStorage.clear());

  it('holds the folder and search for one scope; another starts at the top', () => {
    const { result, rerender } = renderHook(({ scope }) => useFileBrowserState('scoped', scope), {
      initialProps: { scope: 'one' },
    });
    act(() => result.current.setFolder('kawaii/png'));
    act(() => result.current.setQuery('cat'));
    act(() => result.current.setSort('name'));
    act(() => result.current.setView('grid'));
    expect(result.current.folder).toBe('kawaii/png');
    expect(result.current.query).toBe('cat');
    const { setFolder, setQuery } = result.current;

    rerender({ scope: 'two' });
    expect(result.current.folder).toBe('');
    expect(result.current.query).toBe('');
    expect(result.current.sort).toBe('name');
    expect(result.current.view).toBe('grid');
    // Stable across scopes, so an effect keyed on them does not run again for a new one.
    expect(result.current.setFolder).toBe(setFolder);
    expect(result.current.setQuery).toBe(setQuery);

    act(() => result.current.setQuery('dog'));
    expect(result.current.query).toBe('dog');
    expect(result.current.folder).toBe('');
    act(() => result.current.setFolder('out'));
    expect(result.current.folder).toBe('out');
    expect(result.current.query).toBe('');
  });
});

describe('on a coarse pointer', () => {
  const picked = {
    selecting: false,
    isSelected: () => true,
    onToggle: () => undefined,
    onExtend: () => undefined,
  };

  it('folds a row’s checkbox away as below md, and shows the check on its face', () => {
    render(<FileRow file={file('a.png')} onOpen={() => undefined} selection={picked} />);
    const box = screen.getByText('Select a.png', { selector: 'label' }).parentElement;
    expect(box).toHaveClass('pointer-coarse:[&:not(:focus-within)]:sr-only');
    const check = document.querySelector('.md\\:hidden');
    expect(check).toHaveClass('pointer-coarse:flex');
  });

  it('draws a tile’s menu on its name row, with no hover to find it', () => {
    render(
      <FileTile
        file={file('kawaii/a-long-name.png')}
        onOpen={() => undefined}
        renderActions={() => <Menu.Item>Download</Menu.Item>}
      />
    );
    const trigger = screen.getByRole('button', { name: 'Actions for a-long-name.png' });
    const holder = trigger.parentElement!;
    expect(holder).toHaveClass('pointer-coarse:flex', 'pointer-coarse:opacity-100');
    expect(holder).toHaveClass('pointer-coarse:bottom-0', 'pointer-coarse:top-auto');
    const name = screen.getByTitle('a-long-name.png');
    expect(name).toHaveClass('pointer-coarse:pe-8');
  });
});

describe('long names', () => {
  const name = 'a-name-long-enough-to-need-a-second-line-and-more.png';

  it('wraps a tile’s and a row’s name to two lines, keeping the whole name as a title', () => {
    render(
      <>
        <FileTile file={file(name)} onOpen={() => undefined} />
        <FileRow file={file(name)} onOpen={() => undefined} />
      </>
    );
    for (const shown of screen.getAllByTitle(name)) {
      expect(shown).toHaveClass('line-clamp-2', '[overflow-wrap:anywhere]');
      expect(shown).not.toHaveClass('truncate');
    }
  });

  it('keeps a compact row to one line', () => {
    render(<FileRow file={file(name)} density="compact" onOpen={() => undefined} />);
    expect(screen.getByTitle(name)).toHaveClass('truncate');
    expect(screen.getByTitle(name)).not.toHaveClass('line-clamp-2');
  });
});
