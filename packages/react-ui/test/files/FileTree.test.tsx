import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button, Menu } from '../../src';
import {
  FILE_CHUNK,
  FileTree,
  useFileTreeState,
  type FileItem,
  type FileTreeEdit,
  type FileTreeProps,
  type FileTreeTarget,
} from '../../src/files';
import { installPortalRoot } from '../../src/test-setup';

installPortalRoot();

const file = (path: string, size = 1000): FileItem => ({
  path,
  size,
  modTime: '2026-11-01T10:00:00Z',
});

const FILES = [
  file('AGENTS.md'),
  file('notes.txt'),
  file('.agents/skills/pdf/SKILL.md'),
  file('src/main.py'),
  file('src/lib/util.py'),
  file('uploads/photo.png'),
];

type Props = Partial<FileTreeProps<FileItem>> & { scope?: string; storageKey?: string };

function Tree({ scope, storageKey, files = FILES, ...props }: Props) {
  const state = useFileTreeState(storageKey, scope);
  return (
    <div style={{ height: 400 }}>
      <FileTree files={files} state={state} label="Files" onOpen={() => undefined} {...props} />
    </div>
  );
}

const tree = () => screen.getByRole('tree', { name: 'Files' });
const item = (name: string) => within(tree()).getByRole('treeitem', { name });
/** Into the tree: past the search, to its one tab stop. */
const tabIn = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.tab();
  await user.tab();
};
const names = () =>
  within(tree())
    .getAllByRole('treeitem')
    .map((row) => row.getAttribute('aria-label'));

afterEach(() => {
  localStorage.clear();
});

describe('a tree of files', () => {
  it('draws the top level, folders first and by name, the last folders after them, then files', () => {
    render(<Tree lastFolders={['uploads']} />);
    expect(names()).toEqual(['.agents', 'src', 'uploads', 'AGENTS.md', 'notes.txt']);
    const src = item('src');
    expect(src).toHaveAttribute('aria-expanded', 'false');
    expect(src).toHaveAttribute('aria-level', '1');
    expect(src).toHaveAttribute('aria-setsize', '5');
    expect(src).toHaveAttribute('aria-posinset', '2');
    expect(item('AGENTS.md')).not.toHaveAttribute('aria-expanded');
  });

  it('opens a folder where it is, a level in, and closes it again', async () => {
    const user = userEvent.setup();
    render(<Tree />);
    await user.click(item('src'));
    expect(item('src')).toHaveAttribute('aria-expanded', 'true');
    expect(names()).toEqual([
      '.agents',
      'src',
      'lib',
      'main.py',
      'uploads',
      'AGENTS.md',
      'notes.txt',
    ]);
    expect(item('main.py')).toHaveAttribute('aria-level', '2');
    await user.click(item('src'));
    expect(within(tree()).queryByRole('treeitem', { name: 'main.py' })).toBeNull();
  });

  it('names folders as asked, and keeps a folder named to it while nothing is in it', () => {
    render(
      <Tree
        folders={['drafts']}
        folderLabel={(path) => (path === 'uploads' ? 'Your uploads' : undefined)}
      />
    );
    expect(names()).toContain('Your uploads');
    expect(names()).toContain('drafts');
  });

  it('opens a file with the files of its folder, in the order drawn', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<Tree onOpen={onOpen} />);
    await user.click(item('src'));
    await user.click(item('main.py'));
    expect(onOpen).toHaveBeenCalledOnce();
    const [opened, list] = onOpen.mock.calls[0] as [FileItem, FileItem[]];
    expect(opened.path).toBe('src/main.py');
    expect(list.map((entry) => entry.path)).toEqual(['src/main.py']);
  });

  it('says so when there is nothing, and when a search matches nothing', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Tree files={[]} empty="No files yet." />);
    expect(screen.getByText('No files yet.')).toBeInTheDocument();
    expect(screen.queryByRole('tree')).toBeNull();
    unmount();
    render(<Tree />);
    await user.type(screen.getByRole('searchbox', { name: 'Search files' }), 'zzz');
    expect(screen.getByText('Nothing here matches “zzz”.')).toBeInTheDocument();
  });

  it('searches the whole tree, drawing each match under its folders, all open', async () => {
    const user = userEvent.setup();
    render(<Tree />);
    await user.type(screen.getByRole('searchbox', { name: 'Search files' }), 'util');
    expect(names()).toEqual(['src', 'lib', 'util.py']);
    expect(item('src')).toHaveAttribute('aria-expanded', 'true');
    expect(item('util.py')).toHaveAttribute('title', 'src/lib/util.py');
    await user.clear(screen.getByRole('searchbox', { name: 'Search files' }));
    expect(item('src')).toHaveAttribute('aria-expanded', 'false');
  });

  it('draws the muted ones muted, and the file names asked for', () => {
    render(
      <Tree
        isQuiet={(entry) => entry.path === 'notes.txt'}
        nameOf={(entry) => (entry.path === 'AGENTS.md' ? 'Instructions' : entry.path)}
      />
    );
    expect(item('notes.txt').className).toContain('text-neutral-11');
    expect(item('Instructions').className).toContain('text-neutral-12');
  });
});

describe('the keyboard', () => {
  it('is one tab stop, moved with the arrows, Home and End', async () => {
    const user = userEvent.setup();
    render(<Tree />);
    const rows = within(tree()).getAllByRole('treeitem');
    expect(rows.filter((row) => row.tabIndex === 0)).toHaveLength(1);
    await tabIn(user);
    expect(item('.agents')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(item('src')).toHaveFocus();
    expect(item('src').tabIndex).toBe(0);
    expect(item('.agents').tabIndex).toBe(-1);
    await user.keyboard('{End}');
    expect(item('notes.txt')).toHaveFocus();
    await user.keyboard('{Home}');
    expect(item('.agents')).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(item('.agents')).toHaveFocus();
  });

  it('opens a folder with Right and steps in, closes it with Left and steps out', async () => {
    const user = userEvent.setup();
    render(<Tree />);
    await tabIn(user);
    await user.keyboard('{ArrowDown}{ArrowRight}');
    expect(item('src')).toHaveAttribute('aria-expanded', 'true');
    expect(item('src')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(item('lib')).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowLeft}');
    expect(item('src')).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(item('src')).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens with Enter, toggles a folder with Enter or Space', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<Tree onOpen={onOpen} />);
    await tabIn(user);
    await user.keyboard('{Enter}');
    expect(item('.agents')).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(item('.agents')).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard('{End}{Enter}');
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ path: 'notes.txt' }), [
      expect.objectContaining({ path: 'AGENTS.md' }),
      expect.objectContaining({ path: 'notes.txt' }),
    ]);
  });

  it('goes to the row a typed letter starts, and on to the next with the same letter', async () => {
    const user = userEvent.setup();
    render(<Tree files={[...FILES, file('note-2.txt')]} />);
    await tabIn(user);
    await user.keyboard('n');
    expect(item('note-2.txt')).toHaveFocus();
    await user.keyboard('n');
    expect(item('notes.txt')).toHaveFocus();
  });

  it('goes to the row a word typed quickly starts', async () => {
    const user = userEvent.setup();
    render(<Tree files={[...FILES, file('note-2.txt')]} />);
    await tabIn(user);
    await user.keyboard('notes');
    expect(item('notes.txt')).toHaveFocus();
  });

  it('hands F2 and Delete to the caller, for the row they were pressed on', async () => {
    const onKeyCommand = vi.fn();
    const user = userEvent.setup();
    render(<Tree onKeyCommand={onKeyCommand} />);
    await tabIn(user);
    await user.keyboard('{End}{F2}');
    expect(onKeyCommand).toHaveBeenLastCalledWith('rename', {
      kind: 'file',
      file: expect.objectContaining({ path: 'notes.txt' }),
    });
    await user.keyboard('{Home}{Delete}');
    expect(onKeyCommand).toHaveBeenLastCalledWith('delete', { kind: 'folder', path: '.agents' });
  });
});

const menuFor = (target: FileTreeTarget<FileItem>) => {
  if (target.kind === 'root') return <Menu.Item>New file</Menu.Item>;
  const name = target.kind === 'file' ? target.file.path : target.path;
  return <Menu.Item>{`Rename ${name}`}</Menu.Item>;
};

describe('the menu', () => {
  it('opens on a right-click, for the row clicked', async () => {
    render(<Tree renderMenu={menuFor} />);
    fireEvent.contextMenu(item('src'));
    expect(await screen.findByRole('menuitem', { name: 'Rename src' })).toBeInTheDocument();
  });

  it('opens on a right-click in the space under the rows, for the tree itself', async () => {
    render(<Tree renderMenu={menuFor} />);
    const space = tree().parentElement;
    if (space === null) throw new Error('no scroller');
    fireEvent.contextMenu(space);
    expect(await screen.findByRole('menuitem', { name: 'New file' })).toBeInTheDocument();
  });

  it('opens none where the caller has nothing to offer', () => {
    render(<Tree renderMenu={(target) => (target.kind === 'root' ? null : menuFor(target))} />);
    const space = tree().parentElement;
    if (space === null) throw new Error('no scroller');
    fireEvent.contextMenu(space);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens from a row’s own button, for that row, without opening the row', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<Tree renderMenu={menuFor} onOpen={onOpen} />);
    await user.click(
      within(item('AGENTS.md')).getByRole('button', { name: 'Actions for AGENTS.md' })
    );
    expect(await screen.findByRole('menuitem', { name: 'Rename AGENTS.md' })).toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('opens from the menu key on the focused row', async () => {
    const user = userEvent.setup();
    render(<Tree renderMenu={menuFor} />);
    await tabIn(user);
    await user.keyboard('{End}{Shift>}{F10}{/Shift}');
    expect(await screen.findByRole('menuitem', { name: 'Rename notes.txt' })).toBeInTheDocument();
  });

  it('draws no row button and opens nothing without a menu', () => {
    render(<Tree />);
    expect(within(item('AGENTS.md')).queryByRole('button')).toBeNull();
    fireEvent.contextMenu(item('AGENTS.md'));
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

function Editing({
  initial,
  files = FILES,
  onCommit,
  onCancel,
}: {
  initial: FileTreeEdit;
  files?: readonly FileItem[];
  onCommit?: (edit: FileTreeEdit, name: string) => void;
  onCancel?: () => void;
}) {
  const [editing, setEditing] = useState<FileTreeEdit | null>(initial);
  return (
    <Tree
      files={files}
      editing={editing}
      editProblem={(_, name) => (name === 'notes.txt' ? 'That name is taken.' : null)}
      onEditCommit={(edit, name) => {
        onCommit?.(edit, name);
        setEditing(null);
      }}
      onEditCancel={() => {
        onCancel?.();
        setEditing(null);
      }}
    />
  );
}

describe('editing a name in place', () => {
  it('renames a file with its name selected up to the extension', async () => {
    const onCommit = vi.fn();
    const user = userEvent.setup();
    render(
      <Editing
        initial={{ kind: 'rename', path: 'AGENTS.md', isFolder: false }}
        onCommit={onCommit}
      />
    );
    const field = screen.getByRole('textbox', { name: 'New name for AGENTS.md' });
    expect(field).toHaveFocus();
    expect((field as HTMLInputElement).selectionEnd).toBe('AGENTS'.length);
    await user.keyboard('README{Enter}');
    expect(onCommit).toHaveBeenCalledWith(
      { kind: 'rename', path: 'AGENTS.md', isFolder: false },
      'README.md'
    );
  });

  it('says why a name cannot be taken as it is typed, and takes nothing on Enter', async () => {
    const onCommit = vi.fn();
    const user = userEvent.setup();
    render(
      <Editing
        initial={{ kind: 'rename', path: 'AGENTS.md', isFolder: false }}
        onCommit={onCommit}
      />
    );
    const field = screen.getByRole('textbox', { name: 'New name for AGENTS.md' });
    await user.clear(field);
    await user.type(field, 'notes.txt{Enter}');
    expect(screen.getByText('That name is taken.')).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('cancels on Escape and puts focus back on the row', async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup();
    render(
      <Editing initial={{ kind: 'rename', path: 'src', isFolder: true }} onCancel={onCancel} />
    );
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
    expect(item('src')).toHaveFocus();
  });

  it('draws a new file’s field at the top of its folder, opening the folder', async () => {
    const onCommit = vi.fn();
    const user = userEvent.setup();
    render(<Editing initial={{ kind: 'create', what: 'file', in: 'src' }} onCommit={onCommit} />);
    expect(item('src')).toHaveAttribute('aria-expanded', 'true');
    expect(names().slice(1, 4)).toEqual(['src', 'New file', 'lib']);
    const field = screen.getByRole('textbox', { name: 'New file name' });
    expect(field).toHaveFocus();
    await user.keyboard('app.py{Enter}');
    expect(onCommit).toHaveBeenCalledWith({ kind: 'create', what: 'file', in: 'src' }, 'app.py');
  });

  it('draws a new folder’s field at the top of the tree, and a blank name makes nothing', async () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const user = userEvent.setup();
    render(
      <Editing
        initial={{ kind: 'create', what: 'folder', in: '' }}
        onCommit={onCommit}
        onCancel={onCancel}
      />
    );
    expect(names()[0]).toBe('New folder');
    await user.keyboard('{Enter}');
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe('a focus asked for', () => {
  it('leaves focus where it went when the row it asked for is drawn after it', () => {
    const { rerender } = render(
      <>
        <button type="button">Elsewhere</button>
        <Editing initial={{ kind: 'create', what: 'file', in: '' }} />
      </>
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'New file name' }), {
      target: { value: 'late.md' },
    });
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'New file name' }), { key: 'Enter' });
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    rerender(
      <>
        <button type="button">Elsewhere</button>
        <Editing
          initial={{ kind: 'create', what: 'file', in: '' }}
          files={[...FILES, file('late.md')]}
        />
      </>
    );
    expect(item('late.md')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
  });

  it('lands on the row it asked for when focus is still the tree’s', () => {
    const { rerender } = render(<Editing initial={{ kind: 'create', what: 'file', in: '' }} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'New file name' }), {
      target: { value: 'late.md' },
    });
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'New file name' }), { key: 'Enter' });
    rerender(
      <Editing
        initial={{ kind: 'create', what: 'file', in: '' }}
        files={[...FILES, file('late.md')]}
      />
    );
    expect(item('late.md')).toHaveFocus();
  });
});

describe('selecting', () => {
  const selectionActions = (chosen: readonly FileItem[], clear: () => void) => (
    <Button size="sm" onClick={clear}>{`Delete ${chosen.length}`}</Button>
  );

  it('picks with Ctrl-click and Shift-click, and says how many', async () => {
    const user = userEvent.setup();
    render(<Tree renderSelectionActions={selectionActions} />);
    expect(tree()).toHaveAttribute('aria-multiselectable', 'true');
    await user.keyboard('{Control>}');
    await user.click(item('AGENTS.md'));
    await user.keyboard('{/Control}');
    expect(item('AGENTS.md')).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Shift>}');
    await user.click(item('notes.txt'));
    await user.keyboard('{/Shift}');
    expect(screen.getByText('2 files selected')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete 2' }));
    expect(item('AGENTS.md')).toHaveAttribute('aria-selected', 'false');
  });

  it('picks rather than opens while a selection is live, and Space picks too', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<Tree renderSelectionActions={selectionActions} onOpen={onOpen} />);
    await tabIn(user);
    await user.keyboard('{End} ');
    expect(item('notes.txt')).toHaveAttribute('aria-selected', 'true');
    await user.click(item('AGENTS.md'));
    expect(item('AGENTS.md')).toHaveAttribute('aria-selected', 'true');
    expect(onOpen).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByText(/selected/)).toBeNull();
  });

  it('starts from a file’s menu, which a touch reaches by a long press', async () => {
    const user = userEvent.setup();
    render(<Tree renderSelectionActions={selectionActions} renderMenu={menuFor} />);
    fireEvent.contextMenu(item('notes.txt'));
    await user.click(await screen.findByRole('menuitem', { name: 'Select' }));
    expect(screen.getByText('1 file selected')).toBeInTheDocument();
  });
});

describe('a long tree', () => {
  const many = Array.from({ length: FILE_CHUNK * 3 }, (_, n) =>
    file(`big/${String(n).padStart(3, '0')}.png`)
  );

  it('draws its first rows and the rest as they near the screen, or as End asks for them', async () => {
    const user = userEvent.setup();
    render(<Tree files={many} />);
    await user.click(item('big'));
    expect(within(tree()).getAllByRole('treeitem')).toHaveLength(FILE_CHUNK);
    await user.keyboard('{End}');
    expect(item('089.png')).toHaveFocus();
    expect(within(tree()).getAllByRole('treeitem')).toHaveLength(FILE_CHUNK * 3 + 1);
  });
});

describe('revealing a file', () => {
  let scrolled: MockInstance<HTMLElement['scrollIntoView']>;
  beforeEach(() => {
    scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
  });
  afterEach(() => {
    scrolled.mockRestore();
    vi.useRealTimers();
  });

  it('opens every folder above it, then marks it, centres it and focuses it', () => {
    render(<Tree openAt={{ path: 'src/lib/util.py', nonce: 1 }} />);
    expect(item('src')).toHaveAttribute('aria-expanded', 'true');
    expect(item('lib')).toHaveAttribute('aria-expanded', 'true');
    expect(item('util.py')).toHaveAttribute('data-revealed');
    expect(item('util.py')).toHaveFocus();
    expect(scrolled).toHaveBeenCalledWith({ block: 'center' });
  });

  it('lets the mark go on the next key, or after a while', () => {
    vi.useFakeTimers();
    const { unmount } = render(<Tree openAt={{ path: 'AGENTS.md', nonce: 1 }} />);
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(item('AGENTS.md')).not.toHaveAttribute('data-revealed');
    unmount();
    render(<Tree openAt={{ path: 'AGENTS.md', nonce: 2 }} />);
    fireEvent.keyDown(item('AGENTS.md'), { key: 'ArrowDown' });
    expect(item('AGENTS.md')).not.toHaveAttribute('data-revealed');
  });
});

describe('useFileTreeState', () => {
  it('keeps each tree’s open folders for next time, apart from another tree’s', () => {
    const first = renderHook(({ scope }) => useFileTreeState('tree', scope), {
      initialProps: { scope: 'a' },
    });
    act(() => first.result.current.openFolder('src/lib'));
    expect([...first.result.current.open].sort()).toEqual(['src', 'src/lib']);
    first.rerender({ scope: 'b' });
    expect(first.result.current.open.size).toBe(0);
    act(() => first.result.current.toggle('docs'));
    first.unmount();
    const again = renderHook(() => useFileTreeState('tree', 'a'));
    expect([...again.result.current.open].sort()).toEqual(['src', 'src/lib']);
    act(() => again.result.current.closeAll());
    expect(again.result.current.open.size).toBe(0);
    expect(JSON.parse(localStorage.getItem('tree') ?? '{}')).toEqual({ b: ['docs'] });
  });

  it('opens what is above a path, closes one folder, and holds a search per tree', () => {
    const { result, rerender } = renderHook(({ scope }) => useFileTreeState(undefined, scope), {
      initialProps: { scope: 'a' },
    });
    act(() => result.current.openTo('a/b/c.txt'));
    expect([...result.current.open].sort()).toEqual(['a', 'a/b']);
    act(() => result.current.closeFolder('a/b'));
    expect([...result.current.open]).toEqual(['a']);
    act(() => result.current.setQuery('notes'));
    expect(result.current.query).toBe('notes');
    rerender({ scope: 'b' });
    expect(result.current.query).toBe('');
  });

  it('starts empty from storage it cannot read', () => {
    localStorage.setItem('tree', '{not json');
    const { result } = renderHook(() => useFileTreeState('tree', 'a'));
    expect(result.current.open.size).toBe(0);
  });
});

describe('files dropped from outside the page', () => {
  const photo = new File(['png'], 'photo.png', { type: 'image/png' });
  const carrying = (files: File[], folder = false) => ({
    dataTransfer: {
      types: ['Files'],
      files,
      dropEffect: 'none',
      items: files.map((each) => ({
        kind: 'file',
        getAsFile: () => each,
        webkitGetAsEntry: () => ({ isDirectory: folder }),
      })),
    },
  });

  it('land in the folder held over, a file’s folder, or the root, and say where while held', () => {
    const onDropFiles = vi.fn();
    render(<Tree onDropFiles={onDropFiles} />);
    fireEvent.click(item('src'));

    fireEvent.dragOver(item('src'), carrying([photo]));
    expect(item('src')).toHaveAttribute('data-drop-target');
    fireEvent.drop(item('src'), carrying([photo]));
    expect(item('src')).not.toHaveAttribute('data-drop-target');

    fireEvent.drop(item('main.py'), carrying([photo]));
    fireEvent.dragOver(item('notes.txt'), carrying([photo]));
    expect(item('src')).not.toHaveAttribute('data-drop-target');
    expect(tree().parentElement).toHaveAttribute('data-drop-target');
    fireEvent.drop(item('notes.txt'), carrying([photo]));
    fireEvent.drop(screen.getByRole('searchbox', { name: 'Search files' }), carrying([photo]));
    expect(onDropFiles.mock.calls).toEqual([
      ['src', [photo]],
      ['src', [photo]],
      ['', [photo]],
      ['', [photo]],
    ]);
  });

  it('let go of the target when the drag leaves the tree', () => {
    render(<Tree onDropFiles={vi.fn()} />);
    fireEvent.dragEnter(item('src'), carrying([photo]));
    expect(item('src')).toHaveAttribute('data-drop-target');
    fireEvent.dragLeave(item('src'), { relatedTarget: document.body });
    expect(item('src')).not.toHaveAttribute('data-drop-target');
  });

  it('go nowhere a folder refuses, and leave the drop to the browser', () => {
    const onDropFiles = vi.fn();
    render(<Tree onDropFiles={onDropFiles} canDropIn={(folder) => folder !== 'uploads'} />);
    const over = fireEvent.dragOver(item('uploads'), carrying([photo]));
    expect(over).toBe(true);
    expect(item('uploads')).not.toHaveAttribute('data-drop-target');
    fireEvent.drop(item('uploads'), carrying([photo]));
    expect(onDropFiles).not.toHaveBeenCalled();
  });

  it('leave out a folder dropped, and a drag that carries no files', () => {
    const onDropFiles = vi.fn();
    render(<Tree onDropFiles={onDropFiles} />);
    fireEvent.drop(item('src'), carrying([photo], true));
    const text = { dataTransfer: { types: ['text/plain'], files: [], items: [] } };
    expect(fireEvent.dragOver(item('src'), text)).toBe(true);
    fireEvent.drop(item('src'), text);
    expect(onDropFiles).not.toHaveBeenCalled();
  });

  it('are refused by a tree that takes none', () => {
    render(<Tree />);
    expect(fireEvent.dragOver(item('src'), carrying([photo]))).toBe(true);
    expect(item('src')).not.toHaveAttribute('data-drop-target');
  });
});

describe('sourceOf rendering', () => {
  const oneFile = [file('capture-abc123.webp')];

  it('renders a web source as an anchor that opens in a new tab', () => {
    render(
      <Tree
        files={oneFile}
        sourceOf={() => ({
          kind: 'url',
          host: 'example.com',
          href: 'https://example.com/img.webp',
        })}
      />
    );
    const anchor = screen.getByRole('link', { name: 'example.com' });
    expect(anchor).toHaveAttribute('href', 'https://example.com/img.webp');
    expect(anchor).toHaveAttribute('target', '_blank');
    expect(anchor).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders a workspace source as a path that fires onSourceOpen', async () => {
    const user = userEvent.setup();
    const onSourceOpen = vi.fn();
    render(
      <Tree
        files={oneFile}
        sourceOf={() => ({ kind: 'workspace', path: 'uploads/photo.png' })}
        onSourceOpen={onSourceOpen}
      />
    );
    const source = screen.getByRole('button', { name: 'uploads/photo.png' });
    await user.click(source);
    expect(onSourceOpen).toHaveBeenCalledWith({ kind: 'workspace', path: 'uploads/photo.png' });
  });

  it('renders nothing extra when the file has no source', () => {
    render(<Tree files={oneFile} sourceOf={() => null} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
