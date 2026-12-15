import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Menu } from '../../src';
import { FilePlus, Pencil } from 'lucide-react';
import {
  CompactFileList,
  FILE_CHUNK,
  FileStackCard,
  FileBrowser,
  FileGallery,
  FolderPills,
  useFileBrowserState,
  useFileSelection,
  useVectorPicture,
  folderOf,
  type FileBrowserProps,
  type FileItem,
} from '../../src/files';

const NOW = Date.parse('2026-11-01T12:00:00Z');

const file = (path: string, modTime = '2026-11-01T10:00:00Z', size = 1000): FileItem => ({
  path,
  size,
  modTime,
});

const at = (minute: number) => `2026-11-01T10:${String(minute).padStart(2, '0')}:00Z`;

function Browser(props: Partial<FileBrowserProps<FileItem>> & { files: readonly FileItem[] }) {
  const state = useFileBrowserState();
  return <FileBrowser state={state} now={NOW} onOpen={() => undefined} {...props} />;
}

const recents = () => screen.queryByRole('region', { name: 'Recent' });
const opens = (within_: HTMLElement) =>
  within(within_)
    .getAllByRole('button', { name: /^Open / })
    .map((button) => button.getAttribute('aria-label'));

describe('the top of a tree', () => {
  const batch = Array.from({ length: 13 }, (_, n) => file(`out/k${n}.jpg`, at(n + 1)));

  it('opens on what changed last, the folders, then the files directly in it', () => {
    render(<Browser files={[file('notes.md', at(0)), file('kawaii/a.png', at(40)), ...batch]} />);
    const recent = recents();
    if (recent === null) throw new Error('no recents');
    expect(opens(recent).slice(0, 3)).toEqual(['Open a.png', 'Open k12.jpg', 'Open k11.jpg']);
    expect(opens(recent)).toHaveLength(10);
    expect(screen.getByRole('button', { name: /^out\s*13/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^kawaii\s*1/ })).toBeTruthy();
    expect(opens(screen.getByRole('list', { name: 'Files' }))).toEqual(['Open notes.md']);
    expect(screen.queryByRole('navigation', { name: 'Folder' })).toBeNull();
  });

  it('with no files of its own, lists what is beneath it, carrying on from the recents', () => {
    const many = Array.from({ length: 15 }, (_, n) => file(`out/${n}.png`, at(n)));
    render(<Browser files={many} />);
    const list = screen.getByRole('list', { name: 'Files' });
    // The ten newest are in the rail, so the list starts where it ends.
    expect(opens(list)).toEqual([
      'Open 4.png',
      'Open 3.png',
      'Open 2.png',
      'Open 1.png',
      'Open 0.png',
    ]);
    expect(screen.getByText('15 files • 15 KB')).toBeTruthy();
  });

  it('draws no rail where it would hold every file', () => {
    render(<Browser files={[file('notes.md', at(3)), file('out/a.png', at(1))]} />);
    expect(recents()).toBeNull();
    expect(opens(screen.getByRole('list', { name: 'Files' }))).toEqual(['Open notes.md']);
  });

  it('shows a folder it is given while it is empty, and opens it', async () => {
    const user = userEvent.setup();
    render(<Browser files={[file('AGENTS.md', at(1))]} folders={['.agents/skills']} />);
    await user.click(screen.getByRole('button', { name: /^\.agents/ }));
    await user.click(screen.getByRole('button', { name: /^skills/ }));
    expect(screen.getByText('This folder is empty.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Files' })).toBeNull();
  });

  it('leaves quiet files to their own folder', async () => {
    const user = userEvent.setup();
    render(
      <Browser
        files={[...batch, file('captures/hash.webp', at(50))]}
        isQuiet={(entry) => entry.path.startsWith('captures/')}
        folderLabel={(path) => (path === 'captures' ? 'Saved pictures' : undefined)}
      />
    );
    const recent = recents();
    if (recent === null) throw new Error('no recents');
    expect(opens(recent)).not.toContain('Open hash.webp');
    expect(opens(screen.getByRole('list', { name: 'Files' }))).toEqual([
      'Open k2.jpg',
      'Open k1.jpg',
      'Open k0.jpg',
    ]);

    await user.click(screen.getByRole('button', { name: /^Saved pictures/ }));
    expect(opens(screen.getByRole('list', { name: 'Files' }))).toEqual(['Open hash.webp']);
  });
});

describe('moving through folders', () => {
  const files = [
    file('kawaii/index.json', at(1)),
    file('kawaii/png/a.png', at(2)),
    file('kawaii/png/2x/b.png', at(3)),
    file('renders/2026/11/c.png', at(4)),
  ];

  it('opens a folder from its pill: no recents, a way back, and its own files', async () => {
    const user = userEvent.setup();
    render(<Browser files={files} />);
    await user.click(screen.getByRole('button', { name: /^kawaii/ }));

    expect(recents()).toBeNull();
    const crumbs = screen.getByRole('navigation', { name: 'Folder' });
    expect(within(crumbs).getByText('kawaii').getAttribute('aria-current')).toBe('page');
    expect(opens(screen.getByRole('list', { name: 'Files' }))).toEqual(['Open index.json']);

    await user.click(screen.getByRole('button', { name: /^png/ }));
    expect(opens(screen.getByRole('list', { name: 'Files' }))).toEqual(['Open a.png']);

    await user.click(screen.getByRole('button', { name: 'Up one folder' }));
    expect(opens(screen.getByRole('list', { name: 'Files' }))).toEqual(['Open index.json']);

    await user.click(
      within(screen.getByRole('navigation', { name: 'Folder' })).getByRole('button', {
        name: 'Files',
      })
    );
    expect(screen.queryByRole('navigation', { name: 'Folder' })).toBeNull();
  });

  it('shows what is beneath a folder holding only folders, and says so', async () => {
    const user = userEvent.setup();
    render(<Browser files={files} />);
    await user.click(screen.getByRole('button', { name: /^renders/ }));
    expect(screen.getByText(/^Everything in renders: 1 file/)).toBeTruthy();
    expect(opens(screen.getByRole('list', { name: 'Files' }))).toEqual(['Open c.png']);
  });

  it('falls back to the deepest folder left when its files go', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Browser files={files} />);
    await user.click(screen.getByRole('button', { name: /^renders/ }));
    rerender(<Browser files={files.filter((entry) => !entry.path.startsWith('renders/'))} />);
    expect(screen.queryByRole('navigation', { name: 'Folder' })).toBeNull();
    expect(screen.getByRole('button', { name: /^kawaii/ })).toBeTruthy();
  });
});

describe('a folder’s own menu', () => {
  it('stands beside the path, for a folder that has actions', async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    render(
      <Browser
        files={[file('out/a.png')]}
        renderFolderActions={() => <Menu.Item onClick={onRename}>Rename folder</Menu.Item>}
      />
    );
    expect(screen.queryByRole('button', { name: 'Folder actions' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^out/ }));
    await user.click(screen.getByRole('button', { name: 'Folder actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename folder' }));
    expect(onRename).toHaveBeenCalledOnce();
  });

  it('draws none for a folder with nothing to offer', async () => {
    const user = userEvent.setup();
    render(<Browser files={[file('out/a.png')]} renderFolderActions={() => null} />);
    await user.click(screen.getByRole('button', { name: /^out/ }));
    expect(screen.queryByRole('button', { name: 'Folder actions' })).toBeNull();
  });
});

describe('searching', () => {
  const files = [
    file('kawaii/png/clover.png'),
    file('kawaii/stickers/clover.svg'),
    file('out/other.jpg'),
  ];

  it('searches the whole tree, flat, saying where each one is', async () => {
    const user = userEvent.setup();
    render(<Browser files={files} />);
    await user.type(screen.getByRole('searchbox', { name: 'Search files' }), 'clover');

    expect(recents()).toBeNull();
    expect(screen.queryByRole('button', { name: /^kawaii/ })).toBeNull();
    const list = screen.getByRole('list', { name: 'Files' });
    expect(opens(list)).toHaveLength(2);
    // The same name twice: only its folder tells them apart.
    expect(within(list).getByText(/^kawaii\/png • /)).toBeTruthy();
    expect(within(list).getByText(/^kawaii\/stickers • /)).toBeTruthy();
  });

  it('says when nothing matches', async () => {
    const user = userEvent.setup();
    render(<Browser files={files} />);
    await user.type(screen.getByRole('searchbox', { name: 'Search files' }), 'absent');
    expect(screen.getByText('Nothing here matches “absent”.')).toBeTruthy();
  });

  it('leaves the search when a folder is opened', () => {
    const { result } = renderHook(() => useFileBrowserState());
    act(() => result.current.setQuery('clover'));
    act(() => result.current.setFolder('kawaii'));
    expect(result.current.query).toBe('');
    expect(result.current.folder).toBe('kawaii');
  });
});

describe('sort and view', () => {
  afterEach(() => localStorage.clear());

  it('draws rows, pictures included, each saying its size and day, until asked for a grid', async () => {
    const user = userEvent.setup();
    render(<Browser files={[file('a.png'), file('b.png')]} />);
    expect(screen.getByRole('button', { name: 'Show as a grid' })).toBeTruthy();
    expect(screen.getAllByText(/^1000 bytes • /)).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Show as a grid' }));
    expect(screen.getByRole('button', { name: 'Show as a list' })).toBeTruthy();
    expect(screen.queryByText(/^1000 bytes • /)).toBeNull();
  });

  it('orders by what is asked', async () => {
    const user = userEvent.setup();
    render(
      <Browser
        files={[file('small.md', at(2), 10), file('big.md', at(1), 9000), file('n.md', at(3), 50)]}
      />
    );
    const list = () => opens(screen.getByRole('list', { name: 'Files' }));
    expect(list()).toEqual(['Open n.md', 'Open small.md', 'Open big.md']);

    await user.click(screen.getByRole('button', { name: 'Sort: Newest' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Largest' }));
    await waitFor(() => expect(list()).toEqual(['Open big.md', 'Open n.md', 'Open small.md']));
  });

  it('remembers a sort and a view under the key it is given, and survives bad storage', () => {
    const first = renderHook(() => useFileBrowserState('files'));
    act(() => first.result.current.setSort('largest'));
    act(() => first.result.current.setView('list'));
    const second = renderHook(() => useFileBrowserState('files'));
    expect(second.result.current.sort).toBe('largest');
    expect(second.result.current.view).toBe('list');

    localStorage.setItem('files', 'not json');
    const third = renderHook(() => useFileBrowserState('files'));
    expect(third.result.current.sort).toBe('newest');
    expect(third.result.current.view).toBeNull();
  });
});

describe('a long list', () => {
  const many = Array.from({ length: FILE_CHUNK * 2 + 5 }, (_, n) =>
    file(`a/${String(n).padStart(4, '0')}.png`, at(n % 60))
  );

  it('mounts a screenful and grows when asked, and starts over in another folder', async () => {
    const user = userEvent.setup();
    render(<Browser files={[...many, file('b/x.png')]} />);
    await user.click(screen.getByRole('button', { name: /^a\s/ }));
    const list = () => screen.getByRole('list', { name: 'Files' });
    expect(within(list()).getAllByRole('listitem')).toHaveLength(FILE_CHUNK);

    await user.click(screen.getByRole('button', { name: `Show more (${FILE_CHUNK + 5})` }));
    expect(within(list()).getAllByRole('listitem')).toHaveLength(FILE_CHUNK * 2);

    await user.click(screen.getByRole('button', { name: `Show more (5)` }));
    expect(within(list()).getAllByRole('listitem')).toHaveLength(FILE_CHUNK * 2 + 5);
    expect(screen.queryByRole('button', { name: /^Show more/ })).toBeNull();
  });
});

describe('opening and acting on a file', () => {
  it('opens a file with the list it was opened from', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const files = [file('a/1.png', at(1)), file('a/2.png', at(2))];
    render(<Browser files={files} onOpen={onOpen} />);
    await user.click(screen.getByRole('button', { name: /^a\s/ }));
    await user.click(screen.getByRole('button', { name: 'Open 1.png' }));
    expect(onOpen).toHaveBeenCalledOnce();
    const [opened, list] = onOpen.mock.calls[0] as [FileItem, FileItem[]];
    expect(opened.path).toBe('a/1.png');
    expect(list.map((entry) => entry.path)).toEqual(['a/2.png', 'a/1.png']);
  });

  it('offers a file’s menu, and shows the name the caller gives it', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(
      <Browser
        files={[file('captures/abc.md')]}
        nameOf={() => 'Saved note'}
        renderActions={() => <Menu.Item onClick={onDelete}>Delete</Menu.Item>}
      />
    );
    const row = screen.getByRole('list', { name: 'Files' });
    await user.click(within(row).getByRole('button', { name: 'Actions for Saved note' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('draws a picture’s small copy, and a glyph for a file with none', () => {
    render(
      <Browser
        files={[file('a.png', at(2)), file('b.md', at(1))]}
        thumbnailOf={(entry) => (entry.path.endsWith('.png') ? `/thumb/${entry.path}` : undefined)}
      />
    );
    const list = screen.getByRole('list', { name: 'Files' });
    const sources = [...list.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(sources).toEqual(['/thumb/a.png']);
  });
});

describe('selecting', () => {
  const files = [file('a.md', at(3)), file('b.md', at(2)), file('c.md', at(1))];
  const props = {
    files,
    renderSelectionActions: (chosen: readonly FileItem[], clear: () => void) => (
      <button type="button" onClick={clear}>
        Delete {chosen.length}
      </button>
    ),
  };

  it('offers no way to select without something to do with a selection', () => {
    render(<Browser files={files} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('selects by checkbox; a tap then toggles rather than opens, and all can be taken', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<Browser {...props} onOpen={onOpen} />);

    await user.click(screen.getByRole('checkbox', { name: 'Select a.md' }));
    const bar = screen.getByRole('group', { name: 'Selection' });
    expect(within(bar).getByText('1 file selected')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Select b.md' }));
    expect(onOpen).not.toHaveBeenCalled();
    expect(within(bar).getByText('2 files selected')).toBeTruthy();

    await user.click(within(bar).getByRole('button', { name: 'Select all 3' }));
    expect(within(bar).getByRole('button', { name: 'Delete 3' })).toBeTruthy();

    await user.click(within(bar).getByRole('button', { name: 'Delete 3' }));
    expect(screen.queryByRole('group', { name: 'Selection' })).toBeNull();
  });

  it('lets a selection go when its bar is cancelled', async () => {
    const user = userEvent.setup();
    render(<Browser {...props} />);
    await user.click(screen.getByRole('checkbox', { name: 'Select a.md' }));
    await user.click(screen.getByRole('button', { name: 'Cancel selection' }));
    expect(screen.queryByRole('group', { name: 'Selection' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Open a.md' })).toBeTruthy();
  });

  it('selects a range, in the order shown, and forgets a file that has gone', () => {
    const order = ['a', 'b', 'c', 'd', 'e'];
    const { result, rerender } = renderHook(({ present }) => useFileSelection(present), {
      initialProps: { present: order },
    });
    act(() => result.current.toggle('b'));
    act(() => result.current.extendTo('d', order));
    expect([...result.current.selected].sort()).toEqual(['b', 'c', 'd']);

    rerender({ present: ['a', 'b', 'd', 'e'] });
    expect([...result.current.selected].sort()).toEqual(['b', 'd']);

    act(() => result.current.clear());
    expect(result.current.selecting).toBe(false);
    act(() => result.current.extendTo('e', order));
    expect([...result.current.selected]).toEqual(['e']);
    act(() => result.current.extendTo('absent', order));
    expect([...result.current.selected]).toEqual(['e']);
  });
});

describe('a long press', () => {
  const files = [file('a.md', at(2)), file('b.md', at(1))];
  const props = {
    files,
    renderSelectionActions: (chosen: readonly FileItem[], clear: () => void) => (
      <button type="button" onClick={clear}>
        Act on {chosen.length}
      </button>
    ),
  };

  function hold(target: HTMLElement) {
    vi.useFakeTimers();
    fireEvent.pointerDown(target, { pointerId: 1, clientX: 5, clientY: 5, isPrimary: true });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    vi.useRealTimers();
  }

  it('starts a selection, and the click that ends it lands on nothing', () => {
    const onOpen = vi.fn();
    render(<Browser {...props} onOpen={onOpen} />);
    hold(screen.getByRole('button', { name: 'Open a.md' }));
    const bar = screen.getByRole('group', { name: 'Selection' });
    expect(within(bar).getByText('1 file selected')).toBeTruthy();

    // What the list moved under the finger as the bar appeared.
    const under = within(bar).getByRole('button', { name: 'Act on 1' });
    fireEvent.pointerUp(document.body, { pointerId: 1 });
    fireEvent.click(under);
    expect(screen.getByRole('group', { name: 'Selection' })).toBeTruthy();
  });

  it('leaves the next tap alone once the moment has passed', async () => {
    render(<Browser {...props} />);
    hold(screen.getByRole('button', { name: 'Open a.md' }));
    fireEvent.pointerUp(document.body, { pointerId: 1 });
    await new Promise((resolve) => setTimeout(resolve, 450));
    fireEvent.click(screen.getByRole('button', { name: 'Act on 1' }));
    expect(screen.queryByRole('group', { name: 'Selection' })).toBeNull();
  });
});

describe('FolderPills', () => {
  it('draws no row for no folders', () => {
    const { container } = render(<FolderPills folders={[]} onOpen={() => undefined} />);
    expect(container.firstChild).toBeNull();
  });

  it('puts the places every tree has last, in the order given', () => {
    render(
      <FolderPills
        folders={[
          { path: 'captures', count: 1, bytes: 1 },
          { path: 'out', count: 1, bytes: 1 },
          { path: 'uploads', count: 1, bytes: 1 },
          { path: 'kawaii', count: 1, bytes: 1 },
        ]}
        onOpen={() => undefined}
        last={['uploads', 'captures']}
      />
    );
    expect(
      screen.getAllByRole('button').map((button) => button.textContent?.replace(/\d+$/, ''))
    ).toEqual(['out', 'kawaii', 'uploads', 'captures']);
  });

  it('keeps a folder’s count whole however long its name, cutting only the name', () => {
    const name = 'a-folder-whose-name-runs-far-past-the-width-of-its-pill';
    render(
      <FolderPills folders={[{ path: name, count: 128, bytes: 1 }]} onOpen={() => undefined} />
    );
    const label = screen.getByText(name);
    const count = screen.getByText('128');
    expect(label).toHaveClass('truncate');
    expect(count.closest('.truncate')).toBeNull();
  });
});

describe('FileGallery', () => {
  const files = [file('a.png'), file('b.png'), file('c.png')];
  function Gallery({ start, onChange }: { start: FileItem | null; onChange?: () => void }) {
    return (
      <FileGallery
        files={files}
        file={start}
        onFileChange={onChange ?? (() => undefined)}
        renderPreview={(shown) => <p>Showing {shown.path}</p>}
        renderActions={() => <button type="button">Download</button>}
      />
    );
  }

  it('draws nothing with nothing open', () => {
    render(<Gallery start={null} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says where it is, and offers each way it can go', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Gallery start={files[1]} onChange={onChange} />);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('2 of 3')).toBeTruthy();
    expect(within(dialog).getByText('Showing b.png')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Download' })).toBeTruthy();

    await user.click(within(dialog).getByRole('button', { name: 'Next' }));
    expect(onChange).toHaveBeenLastCalledWith(files[2]);
    await user.click(within(dialog).getByRole('button', { name: 'Previous' }));
    expect(onChange).toHaveBeenLastCalledWith(files[0]);
  });

  it('offers no way past either end', async () => {
    const { unmount } = render(<Gallery start={files[0]} />);
    const first = await screen.findByRole('dialog');
    expect(within(first).getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(within(first).getByRole('button', { name: 'Next' })).toBeEnabled();
    unmount();
    render(<Gallery start={files[2]} />);
    const last = await screen.findByRole('dialog');
    expect(within(last).getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('closes when its dialog does', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Gallery start={files[0]} onChange={onChange} />);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(null));
  });
});

describe('CompactFileList', () => {
  const made = Array.from({ length: 7 }, (_, at) => file(`out/k${at}.png`));

  it('shows the first few, the rest on asking, and folds them again', async () => {
    const user = userEvent.setup();
    render(<CompactFileList files={made} label="Files from this reply" onOpen={() => undefined} />);
    const list = screen.getByRole('list', { name: 'Files from this reply' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    await user.click(screen.getByRole('button', { name: 'Show 3 more' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);
    await user.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
  });

  it('shows one past the limit whole, rather than a button for a single row', () => {
    render(<CompactFileList files={made.slice(0, 5)} label="Files" onOpen={() => undefined} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: /^Show / })).toBeNull();
  });

  it('says what happened to each, and draws a gone one from its glyph without asking for it', () => {
    const thumbnailOf = vi.fn((shown: FileItem) => `/thumbs/${shown.path}`);
    const { container } = render(
      <CompactFileList
        files={[file('out/new.png'), file('out/edited.png'), file('out/gone.png')]}
        label="Files"
        thumbnailOf={thumbnailOf}
        metaOf={(shown) => (shown.path.endsWith('gone.png') ? 'Deleted' : 'New · out')}
        badgeOf={(shown) => (shown.path.endsWith('edited.png') ? Pencil : FilePlus)}
        toneOf={(shown) => (shown.path.endsWith('gone.png') ? 'gone' : undefined)}
        onOpen={() => undefined}
      />
    );
    expect(screen.getByText('Deleted')).toBeTruthy();
    expect(screen.getAllByText('New · out')).toHaveLength(2);
    expect(thumbnailOf.mock.calls.map(([shown]) => shown.path)).not.toContain('out/gone.png');
    expect(container.querySelectorAll('[aria-hidden] svg')).toHaveLength(3);
  });

  it('opens a row, and lists one file twice under the keys it is given', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const twice = [file('captures/a.webp'), file('captures/a.webp')];
    render(
      <CompactFileList
        files={twice}
        label="Files"
        keyOf={(shown) => `${twice.indexOf(shown)}`}
        nameOf={(shown) => `Picture ${twice.indexOf(shown) + 1}`}
        onOpen={onOpen}
      />
    );
    await user.click(screen.getByRole('button', { name: 'Open Picture 2' }));
    expect(onOpen).toHaveBeenCalledWith(twice[1]);
  });

  it('draws a footer under the rows, and nothing at all for no files and no footer', () => {
    const { unmount } = render(
      <CompactFileList files={[]} label="Files" onOpen={() => undefined} footer={<p>Read 4</p>} />
    );
    expect(screen.getByText('Read 4')).toBeTruthy();
    unmount();
    const { container } = render(
      <CompactFileList files={[]} label="Files" onOpen={() => undefined} />
    );
    expect(container.innerHTML).toBe('');
  });
});

describe('FileStackCard', () => {
  const shown = Array.from({ length: 14 }, (_, at) => file(`captures/${at}.webp`));
  const thumbnailOf = (entry: FileItem) => `/thumbs/${entry.path}`;

  it('folds many files into a card named by what they are, its faces newest first', () => {
    const { container } = render(
      <FileStackCard
        files={shown}
        summary="14 pictures"
        preview="14 pictures · Final"
        label="Files from this reply"
        thumbnailOf={thumbnailOf}
        onOpen={() => undefined}
      />
    );
    const trigger = screen.getByRole('button', { name: /14 pictures/ });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Files from this reply' })).toBeNull();
    expect(screen.getByText('14 pictures · Final')).toBeTruthy();
    // Unmeasured, it shows eight faces and counts the other six.
    const faces = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(faces.slice(0, 2)).toEqual(['/thumbs/captures/13.webp', '/thumbs/captures/12.webp']);
    expect(faces).toHaveLength(8);
    expect(screen.getByText('+6')).toBeTruthy();
  });

  it('opens to their list, a dozen rows and the rest on asking', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(
      <FileStackCard
        files={shown}
        summary="14 pictures"
        label="Files from this reply"
        thumbnailOf={thumbnailOf}
        onOpen={onOpen}
      />
    );
    await user.click(screen.getByRole('button', { name: /14 pictures/ }));
    const list = screen.getByRole('list', { name: 'Files from this reply' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(12);
    await user.click(within(list).getByRole('button', { name: 'Open 0.webp' }));
    expect(onOpen).toHaveBeenCalledWith(shown[0]);
    await user.click(screen.getByRole('button', { name: 'Show 2 more' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(14);
  });
});

describe('useVectorPicture', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubObserver() {
    const fired: (() => void)[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private readonly callback: IntersectionObserverCallback) {
          fired.push(() =>
            this.callback(
              [{ isIntersecting: true } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver
            )
          );
        }
        observe() {}
        disconnect() {}
      }
    );
    return fired;
  }

  it('fetches nothing until it nears the screen, then draws from a blob', async () => {
    const fired = stubObserver();
    const fetcher = vi.fn(async () => new Response('<svg xmlns="http://www.w3.org/2000/svg"/>'));
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:drawn') }));
    const node = document.createElement('div');
    const { result } = renderHook(() => useVectorPicture('/files/near.svg', node));
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current).toBeNull();

    act(() => fired.forEach((fire) => fire()));
    await waitFor(() => expect(result.current).toBe('blob:drawn'));
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('asks once for one address, however often it nears the screen', async () => {
    const fired = stubObserver();
    const fetcher = vi.fn(async () => new Response('<svg/>'));
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:once') }));
    const node = document.createElement('div');
    const { result } = renderHook(() => useVectorPicture('/files/once.svg', node));
    act(() => fired.forEach((fire) => fire()));
    await waitFor(() => expect(result.current).toBe('blob:once'));
    act(() => fired.forEach((fire) => fire()));
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('shows nothing for one that will not load, or is too large to draw', async () => {
    const fired = stubObserver();
    const fetcher = vi.fn(async (url: string) =>
      url.endsWith('large.svg')
        ? new Response('x'.repeat(300 * 1024))
        : new Response('gone', { status: 404 })
    );
    vi.stubGlobal('fetch', fetcher);
    const node = document.createElement('div');
    const missing = renderHook(() => useVectorPicture('/files/missing.svg', node));
    const large = renderHook(() => useVectorPicture('/files/large.svg', node));
    act(() => fired.forEach((fire) => fire()));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await act(async () => {
      await Promise.resolve();
    });
    expect(missing.result.current).toBeNull();
    expect(large.result.current).toBeNull();
  });

  it('asks for nothing with no address', () => {
    const fired = stubObserver();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const { result } = renderHook(() => useVectorPicture(undefined, document.createElement('div')));
    act(() => fired.forEach((fire) => fire()));
    expect(result.current).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('openAt', () => {
  const files = [
    file('notes.md', at(1)),
    file('kawaii/png/a.png', at(2)),
    file('renders/2026/c.png', at(3)),
  ];

  it('navigates to the containing folder when openAt points at a file', () => {
    expect(folderOf('kawaii/png/a.png')).toBe('kawaii/png');
    render(<Browser files={files} openAt={{ path: 'kawaii/png/a.png' }} />);
    const crumbs = screen.getByRole('navigation', { name: 'Folder' });
    expect(within(crumbs).getByText('png').getAttribute('aria-current')).toBe('page');
    expect(opens(screen.getByRole('list', { name: 'Files' }))).toEqual(['Open a.png']);
  });

  it('highlights the named file without selecting it when openAt is set', () => {
    render(<Browser files={files} openAt={{ path: 'kawaii/png/a.png' }} />);
    const row = screen.getByRole('button', { name: 'Open a.png' }).closest('[data-revealed]');
    expect(row).not.toBeNull();
    expect(document.querySelector('[data-marked]')).toBeNull();
  });

  it('reveals the same file again on a fresh ask, after the reader has moved away', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <Browser files={files} openAt={{ path: 'kawaii/png/a.png', nonce: 1 }} />
    );
    const crumbs = () => screen.getByRole('navigation', { name: 'Folder' });
    expect(within(crumbs()).getByText('png').getAttribute('aria-current')).toBe('page');
    await user.click(within(crumbs()).getByText('kawaii'));
    expect(within(crumbs()).getByText('kawaii').getAttribute('aria-current')).toBe('page');

    rerender(<Browser files={files} openAt={{ path: 'kawaii/png/a.png', nonce: 1 }} />);
    expect(within(crumbs()).getByText('kawaii').getAttribute('aria-current')).toBe('page');
    rerender(<Browser files={files} openAt={{ path: 'kawaii/png/a.png', nonce: 2 }} />);
    expect(within(crumbs()).getByText('png').getAttribute('aria-current')).toBe('page');
    expect(document.querySelector('[data-revealed]')).not.toBeNull();
  });

  it('leaves the browser at its default folder when openAt is absent', () => {
    render(<Browser files={files} />);
    expect(screen.queryByRole('navigation', { name: 'Folder' })).toBeNull();
    expect(opens(screen.getByRole('list', { name: 'Files' }))).toEqual(['Open notes.md']);
    expect(document.querySelector('[data-revealed]')).toBeNull();
  });
});
