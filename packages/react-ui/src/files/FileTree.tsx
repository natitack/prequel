/**
 * A tree of files as an editor's project panel shows one: folders that open where they are, a
 * dense row for each file, and one menu for whatever is right-clicked. Every row reads one
 * listing, so a tree of thousands is walked and searched without asking a server for anything.
 * What is open is the caller's state, so a drawer and a docked panel stay at the same place.
 */

import {
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type TouchEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ChevronRight,
  Ellipsis,
  File as FileIcon,
  Folder,
  FolderOpen,
  SquareCheck,
  type LucideIcon,
} from 'lucide-react';
import { cva } from 'class-variance-authority';
import { ContextMenu } from '../components/ContextMenu';
import { InlineEdit } from '../components/InlineEdit';
import { Menu } from '../components/Menu';
import { SearchField } from '../components/SearchField';
import { SelectionToolbar } from '../components/SelectionToolbar';
import { cn } from '../lib/cn';
import { fileIcon } from './fileIcons';
import { useFileSelection, useNearScreen, useShownFiles, type FileTreeState } from './hooks';
import {
  fileName,
  folderOf,
  indexFiles,
  searchFiles,
  treeRows,
  type FileIndex,
  type FileItem,
  type TreeRow,
} from './model';

/** What a menu was opened on: a file's row, a folder's, or the tree's empty space. */
export type FileTreeTarget<T extends FileItem> =
  { kind: 'file'; file: T } | { kind: 'folder'; path: string } | { kind: 'root' };

/** A name edited where it is drawn: a row renamed, or a new file or folder at a folder's top. */
export type FileTreeEdit =
  | { kind: 'rename'; path: string; isFolder: boolean }
  | { kind: 'create'; what: 'file' | 'folder'; in: string };

/** Where a capture came from: a web page or a path in the workspace. */
export type SourceResult =
  { kind: 'url'; host: string; href: string } | { kind: 'workspace'; path: string };

export interface FileTreeProps<T extends FileItem> {
  files: readonly T[];
  state: FileTreeState;
  /** The tree's accessible name. */
  label: string;
  /** Opens a file; `list` is its folder's files, for a viewer that moves through them. */
  onOpen: (file: T, list: readonly T[]) => void;
  /** Folders drawn while no file is in them yet. */
  folders?: readonly string[];
  /** What a folder reads as; its own name by default. */
  folderLabel?: (path: string) => string | undefined;
  /** Folders drawn after the rest of theirs, in this order. */
  lastFolders?: readonly string[];
  /** What a file reads as; its file name by default. */
  nameOf?: (file: T) => string;
  /** Drawn muted: a file kept for the reader that they rarely open themselves. */
  isQuiet?: (file: T) => boolean;
  /** Where a file came from; `null` where it has no source. Drawn under its name. */
  sourceOf?: (file: T) => SourceResult | null;
  /** Fired when a workspace-path source is activated, to open the file it names. */
  onSourceOpen?: (source: SourceResult) => void;
  /**
   * The items of the menu for what was right-clicked, long-pressed or had its "⋯" pressed, for
   * `Menu.Content`. `null` opens none. Absent, no row has a menu.
   */
  renderMenu?: (target: FileTreeTarget<T>) => ReactNode;
  /** What can be done with the selected files. Absent, nothing can be selected. */
  renderSelectionActions?: (files: readonly T[], clear: () => void) => ReactNode;
  /** The row whose name is being edited, or a new one, drawn as a field. */
  editing?: FileTreeEdit | null;
  /** A changed, non-empty name the edit may take. The caller ends the edit. */
  onEditCommit?: (edit: FileTreeEdit, name: string) => void;
  onEditCancel?: () => void;
  /** Why the edit cannot take a name, said under the field as it is typed; `null` when it can. */
  editProblem?: (edit: FileTreeEdit, name: string) => string | null;
  /** F2 and Delete on a row: the caller starts a rename, or asks before deleting. */
  onKeyCommand?: (command: 'rename' | 'delete', target: FileTreeTarget<T>) => void;
  /**
   * A file to reveal: every folder above it opens, and it is highlighted, in view and focused.
   * A new `nonce` reveals the same path again.
   */
  openAt?: { path: string; nonce?: number } | null;
  /** Said where a tree with no search has nothing to show. */
  empty?: ReactNode;
  /**
   * Files dropped from outside the page: on a folder's row they go in it, on a file's in its
   * folder, and anywhere else in the root, `''`. Folders dropped are left out. Absent, no drop.
   */
  onDropFiles?: (folder: string, files: File[]) => void;
  /** Whether a folder takes files dropped in it; every folder does by default. */
  canDropIn?: (folder: string) => boolean;
  className?: string;
}

/** Where files held over the tree would land: a dashed outline, as the composer draws one. */
const DROP_TARGET =
  'data-[drop-target]:bg-primary-3 data-[drop-target]:outline-dashed data-[drop-target]:outline-2 data-[drop-target]:-outline-offset-2 data-[drop-target]:outline-primary-8';

export const fileTreeRowVariants = cva(
  [
    'group/row relative flex min-h-11 min-w-0 cursor-default items-center gap-1.5 rounded-control pe-1 text-sm select-none',
    'md:min-h-6 pointer-coarse:min-h-11 [-webkit-touch-callout:none]',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-8',
    // A revealed file: a tint and a ring that fade when it lets go, at once with reduced motion.
    'transition-[background-color,box-shadow] motion-reduce:transition-none',
    'data-[revealed]:bg-primary-3 data-[revealed]:ring-2 data-[revealed]:ring-inset data-[revealed]:ring-primary-8',
    DROP_TARGET,
  ],
  {
    variants: {
      look: {
        plain: 'hover:bg-surface-control',
        current: 'bg-surface-control',
        selected: 'bg-primary-3',
      },
      quiet: {
        true: 'text-neutral-11',
        false: 'text-neutral-12',
      },
    },
    defaultVariants: { look: 'plain', quiet: false },
  }
);

/** How far each level steps in, and where its guide line runs: under its folder's chevron. */
const INDENT_REM = 1;
const START_REM = 0.25;
const indentOf = (depth: number) => `${START_REM + depth * INDENT_REM}rem`;
const guideAt = (depth: number) => `${START_REM + depth * INDENT_REM + 0.5}rem`;

/** How long a revealed file stays highlighted when nothing else lets it go. */
const REVEAL_MS = 4000;
/** How long a run of typed letters stays one search for a row. */
const TYPEAHEAD_MS = 700;
/** How long after the menu key a contextmenu event is that key's own. */
const AFTER_MENU_MS = 700;
/** A touch held this long opens the menu, so the click its lifting makes is not a tap. */
const LONG_PRESS_MS = 450;
/** How long a focus asked for waits for its row to be drawn, as a listing read again. */
const FOCUS_WAIT_MS = 5000;

type Row<T extends FileItem> = TreeRow<T> | { kind: 'create'; path: string; depth: number };

const CREATE_ROW = '\u0000create';

/** The rows, with a new name's field at the top of the folder it goes in. */
function withCreateRow<T extends FileItem>(
  rows: readonly TreeRow<T>[],
  edit: FileTreeEdit | null
): Row<T>[] {
  if (edit?.kind !== 'create') return [...rows];
  if (edit.in === '') return [{ kind: 'create', path: CREATE_ROW, depth: 0 }, ...rows];
  const at = rows.findIndex((row) => row.kind === 'folder' && row.path === edit.in);
  if (at === -1) return [...rows];
  const create: Row<T> = { kind: 'create', path: CREATE_ROW, depth: rows[at].depth + 1 };
  return [...rows.slice(0, at + 1), create, ...rows.slice(at + 1)];
}

type Step = { focus: number } | { open: string } | { close: string } | null;

/** Where an arrow, Home or End goes from the row at `position`, as a tree's keys go. */
function stepFor<T extends FileItem>(key: string, position: number, rows: readonly Row<T>[]): Step {
  const row = rows[position];
  const last = rows.length - 1;
  if (key === 'ArrowDown') return { focus: Math.min(position + 1, last) };
  if (key === 'ArrowUp') return { focus: Math.max(position - 1, 0) };
  if (key === 'Home') return { focus: 0 };
  if (key === 'End') return { focus: last };
  if (key === 'ArrowRight' && row.kind === 'folder') {
    if (!row.open) return { open: row.path };
    return (rows[position + 1]?.depth ?? -1) > row.depth ? { focus: position + 1 } : null;
  }
  if (key !== 'ArrowLeft') return null;
  if (row.kind === 'folder' && row.open) return { close: row.path };
  const parent = folderOf(row.path);
  const at = parent === '' ? -1 : rows.findIndex((each) => each.path === parent);
  return at === -1 ? null : { focus: at };
}

/** A key that asks the caller, or the menu, for something; `null` for any other. */
function commandFor(event: KeyboardEvent): 'rename' | 'delete' | 'menu' | null {
  if (event.key === 'F2') return 'rename';
  if (event.key === 'Delete' || (event.key === 'Backspace' && event.metaKey)) return 'delete';
  if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) return 'menu';
  return null;
}

const typedLetter = (event: KeyboardEvent) =>
  event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey;

function Guides({ depth }: { depth: number }) {
  return (
    <>
      {Array.from({ length: depth }, (_, level) => (
        <span
          key={level}
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-px bg-border-structural"
          style={{ insetInlineStart: guideAt(level) }}
        />
      ))}
    </>
  );
}

function Glyph({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return <Icon aria-hidden className={cn('size-4 shrink-0 text-neutral-11', className)} />;
}

/** A folder's chevron, turned while it is open; a file's room for one, so names line up. */
function Chevron({ folder, open }: { folder: boolean; open: boolean }) {
  if (!folder) return <span aria-hidden className="size-4 shrink-0" />;
  return (
    <Glyph
      icon={ChevronRight}
      className={cn(
        'text-neutral-10 transition-transform motion-reduce:transition-none',
        open && 'rotate-90'
      )}
    />
  );
}

interface RowMenu<T extends FileItem> {
  handle: ReturnType<typeof Menu.createHandle<FileTreeTarget<T>>>;
  id: string;
  target: FileTreeTarget<T>;
}

/** A row's "⋯": out of the tab order, as the menu key reaches the same menu from the row. */
function RowMenuButton<T extends FileItem>({ menu, name }: { menu: RowMenu<T>; name: string }) {
  return (
    <Menu.Trigger
      handle={menu.handle}
      payload={menu.target}
      id={menu.id}
      render={
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Actions for ${name}`}
          className={cn(
            'grid size-11 shrink-0 place-items-center rounded-control text-neutral-11 md:size-6 pointer-coarse:size-11',
            'hover:bg-surface-chrome hover:text-neutral-12',
            'opacity-100 md:opacity-0 md:group-hover/row:opacity-100 md:group-focus-within/row:opacity-100 md:data-[popup-open]:opacity-100 pointer-coarse:opacity-100',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-8'
          )}
        />
      }
      // The row under it opens or toggles on a click; this one is the menu's alone.
      onClick={(event: MouseEvent) => event.stopPropagation()}
    >
      <Ellipsis aria-hidden className="size-4" />
    </Menu.Trigger>
  );
}

interface FileTreeRowProps<T extends FileItem> {
  row: TreeRow<T>;
  name: string;
  look: 'plain' | 'current' | 'selected';
  quiet: boolean;
  tabbable: boolean;
  revealed: boolean;
  /** Files held over the tree would land in this folder. */
  dropTarget: boolean;
  /** `undefined` where nothing can be selected. */
  selected?: boolean;
  /** The full path, said on hover where a search draws rows away from their usual place. */
  title?: string;
  /** The name's field while it is renamed; the row then neither opens nor has a menu. */
  field: ReactNode;
  source: SourceResult | null;
  onSourceOpen?: (source: SourceResult) => void;
  menu: RowMenu<T> | null;
  onPress: (event: MouseEvent) => void;
}

function FileTreeRow<T extends FileItem>({
  row,
  name,
  look,
  quiet,
  tabbable,
  revealed,
  dropTarget,
  selected,
  title,
  field,
  source,
  onSourceOpen,
  menu,
  onPress,
}: FileTreeRowProps<T>) {
  const folder = row.kind === 'folder';
  const open = folder && row.open;
  return (
    <div
      role="treeitem"
      aria-label={name}
      aria-level={row.depth + 1}
      aria-setsize={row.setSize}
      aria-posinset={row.posInSet}
      aria-expanded={folder ? open : undefined}
      aria-selected={selected}
      tabIndex={tabbable && field === null ? 0 : -1}
      data-path={row.path}
      data-revealed={revealed ? '' : undefined}
      data-drop-target={dropTarget ? '' : undefined}
      title={title}
      className={fileTreeRowVariants({ look, quiet })}
      style={{ paddingInlineStart: indentOf(row.depth) }}
      onClick={field === null ? onPress : undefined}
    >
      <Guides depth={row.depth} />
      <Chevron folder={folder} open={open} />
      <Glyph icon={folder ? (open ? FolderOpen : Folder) : fileIcon(row.path)} />
      {field !== null ? (
        field
      ) : source === null ? (
        <span className="min-w-0 flex-1 truncate">{name}</span>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate">{name}</span>
          {source.kind === 'url' ? (
            <a
              href={source.href}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate text-neutral-11"
            >
              {source.host}
            </a>
          ) : (
            <span
              role="button"
              tabIndex={0}
              className="truncate text-neutral-11"
              onClick={(event) => {
                // The row under it opens the capture itself; a source press must stop there.
                event.stopPropagation();
                onSourceOpen?.(source);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.stopPropagation();
                  onSourceOpen?.(source);
                }
              }}
            >
              {source.path}
            </span>
          )}
        </span>
      )}
      {menu !== null && field === null && <RowMenuButton menu={menu} name={name} />}
    </div>
  );
}

/** The row a new file or folder is named in, at the top of the folder it goes in. */
function CreateRow({
  depth,
  what,
  selectable,
  children,
}: {
  depth: number;
  what: 'file' | 'folder';
  selectable: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="treeitem"
      aria-level={depth + 1}
      aria-label={what === 'folder' ? 'New folder' : 'New file'}
      aria-selected={selectable ? false : undefined}
      className={fileTreeRowVariants()}
      style={{ paddingInlineStart: indentOf(depth) }}
    >
      <Guides depth={depth} />
      <Chevron folder={false} open={false} />
      <Glyph icon={what === 'folder' ? Folder : FileIcon} />
      {children}
    </div>
  );
}

/** A focus asked for, which lands once its row is drawn. */
interface FocusAsk {
  path: string;
  center: boolean;
}

/** The rows drawn: the listing or a search's matches, open as `state` says, and a new name's. */
function useTreeRows<T extends FileItem>(
  files: readonly T[],
  state: FileTreeState,
  folders: readonly string[] | undefined,
  lastFolders: readonly string[] | undefined,
  editing: FileTreeEdit | null
) {
  const searching = state.query.trim() !== '';
  const shownFiles = useMemo(
    () => (searching ? searchFiles(files, state.query) : files),
    [searching, files, state.query]
  );
  const index = useMemo(
    () => indexFiles(shownFiles, searching ? [] : folders),
    [shownFiles, searching, folders]
  );
  const { open } = state;
  const tree = useMemo(
    () => treeRows(index, searching ? () => true : (folder) => open.has(folder), { lastFolders }),
    [index, searching, open, lastFolders]
  );
  const rows = useMemo(() => withCreateRow(tree, editing), [tree, editing]);
  const at = useMemo(() => new Map(rows.map((row, position) => [row.path, position])), [rows]);
  const filePaths = useMemo(
    () => tree.flatMap((row) => (row.kind === 'file' ? [row.path] : [])),
    [tree]
  );
  return { searching, shownFiles, tree, rows, at, filePaths };
}

/** Tells the state which folders this tree holds while it is drawn: what back and forward read. */
function useHeldFolders<T extends FileItem>(
  hold: FileTreeState['hold'],
  files: readonly T[],
  folders: readonly string[] | undefined
) {
  useEffect(() => {
    if (hold === undefined) return;
    // Built on the first ask, from every file: a search draws fewer, and the tree holds them all.
    let index: FileIndex<T> | undefined;
    hold((folder) => (index ??= indexFiles(files, folders)).has(folder));
    return () => hold(null);
  }, [hold, files, folders]);
}

/**
 * The row the tree's one tab stop is on, and the focus that moves it: asked for, it lands once its
 * row is drawn, after a move, an edit or a listing read again, or lapses. A reveal is such an ask,
 * with every folder above the file opened and the file marked until a press, a key or a while.
 */
function useTreeFocus(
  treeRef: { current: HTMLDivElement | null },
  openAt: FileTreeProps<FileItem>['openAt'],
  { openTo, setQuery }: Pick<FileTreeState, 'openTo' | 'setQuery'>
) {
  const [current, setCurrent] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const focusAsked = useRef<FocusAsk | null>(null);
  const ask = (path: string, center: boolean) => {
    const asked = { path, center };
    focusAsked.current = asked;
    window.setTimeout(() => {
      if (focusAsked.current === asked) focusAsked.current = null;
    }, FOCUS_WAIT_MS);
  };
  const focusRow = (path: string) => {
    setCurrent(path);
    ask(path, false);
  };
  useLayoutEffect(() => {
    const asked = focusAsked.current;
    if (asked === null) return;
    const node = [...(treeRef.current?.querySelectorAll<HTMLElement>('[data-path]') ?? [])].find(
      (row) => row.dataset.path === asked.path
    );
    if (node === undefined) return;
    focusAsked.current = null;
    // Only a reveal takes focus from elsewhere: a row drawn late leaves an editor it opened alone.
    const active = document.activeElement;
    const elsewhere =
      active !== null && active !== document.body && !treeRef.current?.contains(active);
    if (elsewhere && !asked.center) return;
    if (asked.center) node.scrollIntoView?.({ block: 'center' });
    node.focus({ preventScroll: asked.center });
  });
  const openPath = openAt?.path ?? null;
  const openNonce = openAt?.nonce;
  const askRef = useRef(ask);
  useLayoutEffect(() => {
    askRef.current = ask;
  });
  useEffect(() => {
    if (openPath === null) return;
    setQuery('');
    openTo(openPath);
    setRevealed(openPath);
    setCurrent(openPath);
    askRef.current(openPath, true);
  }, [openPath, openNonce, openTo, setQuery]);
  useEffect(() => {
    if (revealed === null) return;
    const timer = window.setTimeout(() => setRevealed(null), REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [revealed]);
  const letGo = () => {
    if (revealed !== null) setRevealed(null);
  };
  return { current, setCurrent, revealed, letGo, focusRow };
}

/**
 * Where the tree's one tab stop is, the row focus last moved to or else its first, and how many
 * rows must be drawn for it and for a name being edited to be among them.
 */
function placeOf<T extends FileItem>(
  rows: readonly Row<T>[],
  at: ReadonlyMap<string, number>,
  current: string | null,
  editing: FileTreeEdit | null
) {
  const currentAt = at.get(current ?? '') ?? -1;
  const editPath = editing?.kind === 'rename' ? editing.path : CREATE_ROW;
  const editAt = editing === null ? -1 : (at.get(editPath) ?? -1);
  return {
    tabStop: currentAt === -1 ? (rows[0]?.path ?? null) : current,
    mountTo: Math.max(currentAt, editAt) + 1,
  };
}

/** A new name goes in an open folder, so its field is drawn where it will land. */
function useOpenWhereCreated(editing: FileTreeEdit | null, openFolder: (folder: string) => void) {
  const createIn = editing?.kind === 'create' ? editing.in : null;
  useEffect(() => {
    if (createIn !== null && createIn !== '') openFolder(createIn);
  }, [createIn, openFolder]);
}

/** What stands for a tree with no rows: a search that matched nothing, or the caller's note. */
const carriesFiles = (event: DragEvent) => [...event.dataTransfer.types].includes('Files');

/** The files a drop carries, leaving out a folder, whose bytes a page cannot read. */
function droppedFiles(transfer: DataTransfer): File[] {
  const items = [...(transfer.items ?? [])];
  if (items.length === 0) return [...transfer.files];
  return items.flatMap((item) => {
    if (item.kind !== 'file' || item.webkitGetAsEntry?.()?.isDirectory === true) return [];
    const file = item.getAsFile();
    return file === null ? [] : [file];
  });
}

/**
 * Files dragged in from outside, and the folder they would land in while held over the tree:
 * `null` while none are, or where they cannot go.
 */
function useFileDrop(
  folderUnder: (node: HTMLElement) => string,
  onDropFiles: ((folder: string, files: File[]) => void) | undefined,
  canDropIn: ((folder: string) => boolean) | undefined
) {
  const [target, setTarget] = useState<string | null>(null);
  const aim = (event: DragEvent<HTMLDivElement>) => {
    if (onDropFiles === undefined || !carriesFiles(event)) return null;
    const folder = folderUnder(event.target as HTMLElement);
    if (canDropIn?.(folder) === false) {
      setTarget(null);
      return null;
    }
    // Taking the event is what lets the browser drop here at all.
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setTarget(folder);
    return folder;
  };
  const handlers =
    onDropFiles === undefined
      ? {}
      : {
          onDragEnter: aim,
          onDragOver: aim,
          onDragLeave: (event: DragEvent<HTMLDivElement>) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(null);
          },
          onDrop: (event: DragEvent<HTMLDivElement>) => {
            const folder = aim(event);
            setTarget(null);
            if (folder === null) return;
            const files = droppedFiles(event.dataTransfer);
            if (files.length > 0) onDropFiles(folder, files);
          },
        };
  return { target, handlers };
}

function noteOf(rows: number, query: string, empty: ReactNode): ReactNode {
  if (rows > 0) return null;
  if (query.trim() !== '') return `Nothing here matches “${query.trim()}”.`;
  return empty ?? null;
}

export function FileTree<T extends FileItem>({
  files,
  state,
  label,
  onOpen,
  folders,
  folderLabel,
  lastFolders,
  nameOf,
  isQuiet,
  sourceOf,
  onSourceOpen,
  renderMenu,
  renderSelectionActions,
  editing = null,
  onEditCommit,
  onEditCancel,
  editProblem,
  onKeyCommand,
  openAt = null,
  empty,
  onDropFiles,
  canDropIn,
  className,
}: FileTreeProps<T>) {
  const treeId = useId();
  const { searching, shownFiles, tree, rows, at, filePaths } = useTreeRows(
    files,
    state,
    folders,
    lastFolders,
    editing
  );
  useHeldFolders(state.hold, files, folders);
  const selection = useFileSelection(filePaths);
  const selectable = renderSelectionActions !== undefined;
  const menuOn = renderMenu !== undefined || selectable;
  const treeRef = useRef<HTMLDivElement | null>(null);
  const { current, setCurrent, revealed, letGo, focusRow } = useTreeFocus(treeRef, openAt, state);
  const [menuTarget, setMenuTarget] = useState<FileTreeTarget<T>>({ kind: 'root' });
  const menuHandle = useMemo(() => Menu.createHandle<FileTreeTarget<T>>(), []);
  const typed = useRef({ text: '', at: 0 });
  const touchedAt = useRef<number | null>(null);
  const keyboardMenuAt = useRef(-Infinity);

  const { tabStop, mountTo } = placeOf(rows, at, current, editing);
  const shown = useShownFiles(rows, state.query, mountTo);
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);
  useNearScreen(sentinel, shown.showMore);

  const labelOf = (row: Row<T>) => {
    if (row.kind === 'folder') return folderLabel?.(row.path) ?? fileName(row.path);
    if (row.kind === 'file') return nameOf?.(row.file) ?? fileName(row.path);
    return '';
  };
  const targetOf = (row: Row<T> | undefined): FileTreeTarget<T> => {
    if (row?.kind === 'file') return { kind: 'file', file: row.file };
    if (row?.kind === 'folder') return { kind: 'folder', path: row.path };
    return { kind: 'root' };
  };
  const triggerIdOf = (path: string) => `${treeId}-menu-${encodeURIComponent(path)}`;
  const folderUnder = (node: HTMLElement) => {
    const path = node.closest<HTMLElement>('[data-path]')?.dataset.path;
    const row = path === undefined ? undefined : rows[at.get(path) ?? -1];
    if (row?.kind === 'folder') return row.path;
    return row === undefined ? '' : folderOf(row.path);
  };
  const drop = useFileDrop(folderUnder, onDropFiles, canDropIn);

  useOpenWhereCreated(editing, state.openFolder);

  const itemsFor = (target: FileTreeTarget<T>): ReactNode => {
    const own = renderMenu?.(target) ?? null;
    if (target.kind !== 'file' || !selectable) return own;
    const { path } = target.file;
    return (
      <>
        <Menu.Item onClick={() => selection.toggle(path)}>
          <SquareCheck className="size-4 shrink-0" aria-hidden />
          {selection.selected.has(path) ? 'Deselect' : 'Select'}
        </Menu.Item>
        {own}
      </>
    );
  };

  const press = (row: Row<T>, event?: MouseEvent) => {
    setCurrent(row.path);
    if (row.kind === 'folder') state.toggle(row.path);
    if (row.kind !== 'file') return;
    if (selectable && event && (event.metaKey || event.ctrlKey)) selection.toggle(row.path);
    else if (selectable && event?.shiftKey) selection.extendTo(row.path, filePaths);
    else if (selectable && selection.selecting) selection.toggle(row.path);
    else
      onOpen(
        row.file,
        tree.flatMap((each) =>
          each.kind === 'file' && folderOf(each.path) === folderOf(row.path) ? [each.file] : []
        )
      );
  };

  const findTyped = (from: number, text: string) => {
    for (let step = 0; step < rows.length; step += 1) {
      const row = rows[(from + step) % rows.length];
      if (labelOf(row).toLowerCase().startsWith(text)) return row.path;
    }
    return null;
  };

  const typeAhead = (event: KeyboardEvent, position: number) => {
    const text =
      (event.timeStamp - typed.current.at < TYPEAHEAD_MS ? typed.current.text : '') +
      event.key.toLowerCase();
    typed.current = { text, at: event.timeStamp };
    // One letter, or the same one again, steps to the next row it starts; a word goes on from here.
    const repeated = [...text].every((letter) => letter === text[0]);
    const found = repeated ? findTyped(position + 1, text[0]) : findTyped(position, text);
    if (found !== null) focusRow(found);
  };

  /** Space and Enter: Space picks a file where files can be picked, and otherwise opens. */
  const activate = (event: KeyboardEvent, row: TreeRow<T>) => {
    if (event.key === ' ' && selectable && row.kind === 'file') selection.toggle(row.path);
    else press(row);
  };

  const command = (event: KeyboardEvent, row: TreeRow<T>) => {
    const asked = commandFor(event);
    if (asked === 'menu') {
      if (!menuOn) return false;
      keyboardMenuAt.current = event.timeStamp;
      menuHandle.open(triggerIdOf(row.path));
    } else if (asked !== null) onKeyCommand?.(asked, targetOf(row));
    else if (event.key === 'Enter' || event.key === ' ') activate(event, row);
    else if (event.key === 'Escape' && selection.selecting) selection.clear();
    else return false;
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const node = event.target as HTMLElement;
    // Keys typed into a name's field, or pressed on a row's "⋯", are theirs.
    if (node.getAttribute('role') !== 'treeitem' || node.dataset.path === undefined) return;
    const position = at.get(node.dataset.path) ?? -1;
    const row = rows[position] as Row<T> | undefined;
    if (row === undefined || row.kind === 'create') return;
    const step = stepFor(event.key, position, rows);
    if (step !== null && 'focus' in step) focusRow(rows[step.focus].path);
    else if (step !== null && 'open' in step) state.openFolder(step.open);
    else if (step !== null) state.closeFolder(step.close);
    else if (typedLetter(event)) typeAhead(event, position);
    else if (!command(event, row)) return;
    event.preventDefault();
    event.stopPropagation();
  };

  /** The menu's target from what was pressed: `false` where there is nothing to offer. */
  const aimMenu = (node: HTMLElement) => {
    const path = node.closest<HTMLElement>('[data-path]')?.dataset.path;
    const target = targetOf(path === undefined ? undefined : rows[at.get(path) ?? -1]);
    if (itemsFor(target) === null) return false;
    if (path !== undefined) setCurrent(path);
    setMenuTarget(target);
    return true;
  };

  // A long press opens the menu from a touch, with no contextmenu event to aim it by.
  const onTouchStartCapture = (event: TouchEvent<HTMLDivElement>) => {
    touchedAt.current = event.timeStamp;
    if (event.touches.length === 1) aimMenu(event.target as HTMLElement);
  };

  const onContextMenuCapture = (event: MouseEvent<HTMLDivElement>) => {
    const node = event.target as HTMLElement;
    const fromKey = event.timeStamp - keyboardMenuAt.current < AFTER_MENU_MS;
    // The menu key's own contextmenu event, after its keydown opened the row's menu; and a name's
    // field, whose right-click is the browser's.
    if (fromKey || node.closest('input') !== null) {
      event.stopPropagation();
      if (fromKey) event.preventDefault();
      return;
    }
    if (!aimMenu(node)) event.stopPropagation();
  };

  const editField = (edit: FileTreeEdit, value: string, what: string) => (
    <InlineEdit
      value={value}
      label={what}
      select={edit.kind === 'rename' && !edit.isFolder ? 'stem' : 'all'}
      validate={editProblem ? (name) => editProblem(edit, name) : undefined}
      onCommit={(name) => {
        const parent = edit.kind === 'rename' ? folderOf(edit.path) : edit.in;
        focusRow(parent === '' ? name : `${parent}/${name}`);
        onEditCommit?.(edit, name);
      }}
      onClose={() => {
        if (edit.kind === 'rename') focusRow(edit.path);
        else if (edit.in !== '') focusRow(edit.in);
        onEditCancel?.();
      }}
      className="min-w-0 flex-1 py-0.5"
    />
  );

  const drawRow = (row: Row<T>) => {
    if (row.kind === 'create') {
      if (editing?.kind !== 'create') return null;
      const what = editing.what === 'folder' ? 'New folder name' : 'New file name';
      return (
        <CreateRow key={row.path} depth={row.depth} what={editing.what} selectable={selectable}>
          {editField(editing, '', what)}
        </CreateRow>
      );
    }
    const name = labelOf(row);
    const picked = row.kind === 'file' && selection.selected.has(row.path);
    const renaming = editing?.kind === 'rename' && editing.path === row.path;
    return (
      <FileTreeRow
        key={row.path}
        row={row}
        name={name}
        source={row.kind === 'file' ? (sourceOf?.(row.file) ?? null) : null}
        onSourceOpen={onSourceOpen}
        look={picked ? 'selected' : row.path === current ? 'current' : 'plain'}
        quiet={row.kind === 'file' && (isQuiet?.(row.file) ?? false)}
        tabbable={row.path === tabStop}
        revealed={revealed === row.path}
        dropTarget={row.kind === 'folder' && drop.target === row.path}
        selected={selectable && row.kind === 'file' ? picked : undefined}
        title={row.kind === 'file' && searching ? row.path : undefined}
        field={renaming ? editField(editing, fileName(row.path), `New name for ${name}`) : null}
        menu={
          menuOn ? { handle: menuHandle, id: triggerIdOf(row.path), target: targetOf(row) } : null
        }
        onPress={(event) => {
          const held = touchedAt.current === null ? 0 : event.timeStamp - touchedAt.current;
          touchedAt.current = null;
          if (held < LONG_PRESS_MS) press(row, event);
        }}
      />
    );
  };

  const selected = shownFiles.filter((file) => selection.selected.has(file.path));
  const note = noteOf(rows.length, state.query, empty);

  return (
    // Captured, so any press or key inside lets a revealed file go before it acts.
    <div
      className={cn('flex min-h-0 min-w-0 flex-1 flex-col gap-2', className)}
      onPointerDownCapture={letGo}
      onKeyDownCapture={letGo}
      {...drop.handlers}
    >
      <SearchField
        label="Search files"
        placeholder="Search files"
        value={state.query}
        onValueChange={state.setQuery}
      />
      {selectable && selection.selecting && (
        <SelectionToolbar
          count={selection.selected.size}
          noun={['file', 'files']}
          onCancel={selection.clear}
          actions={renderSelectionActions(selected, selection.clear)}
        />
      )}
      <ContextMenu>
        <ContextMenu.Trigger
          className={cn(
            '-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-control px-1',
            DROP_TARGET
          )}
          data-drop-target={drop.target === '' ? '' : undefined}
          onContextMenuCapture={menuOn ? onContextMenuCapture : (event) => event.stopPropagation()}
          onTouchStartCapture={
            menuOn ? onTouchStartCapture : (event) => void (touchedAt.current = event.timeStamp)
          }
        >
          {note !== null ? (
            <p className="px-1 py-2 text-sm text-neutral-11">{note}</p>
          ) : (
            <div
              ref={treeRef}
              role="tree"
              aria-label={label}
              aria-multiselectable={selectable || undefined}
              className="flex min-w-0 flex-col pb-2"
              onKeyDown={onKeyDown}
              // A drawer around it starts a swipe on a mouse press outside a button and captures
              // the pointer, which would take the row's click: a row is as much a control as one.
              onPointerDown={(event) => {
                if (event.pointerType !== 'touch') event.stopPropagation();
              }}
            >
              {shown.shown.map(drawRow)}
            </div>
          )}
          {shown.rest > 0 && <div ref={setSentinel} aria-hidden className="h-px" />}
        </ContextMenu.Trigger>
        {menuOn && <ContextMenu.Content>{itemsFor(menuTarget)}</ContextMenu.Content>}
      </ContextMenu>
      {menuOn && (
        <Menu handle={menuHandle}>
          {({ payload }: { payload: unknown }) => (
            <Menu.Content align="end">
              {payload === undefined ? null : itemsFor(payload as FileTreeTarget<T>)}
            </Menu.Content>
          )}
        </Menu>
      )}
    </div>
  );
}
