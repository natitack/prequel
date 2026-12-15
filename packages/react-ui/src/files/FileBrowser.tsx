/**
 * A tree of files as a phone's file manager shows one: what changed last, the folders here, then
 * this folder's files. Every list reads one listing, so a tree of thousands is searched and walked
 * without asking a server for anything. Its state is the caller's, so two views stay in step.
 */

import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ChevronLeft, EllipsisVertical } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { Button } from '../components/Button';
import { IconButton } from '../components/IconButton';
import { Menu } from '../components/Menu';
import { SearchField } from '../components/SearchField';
import { SelectionToolbar } from '../components/SelectionToolbar';
import { FileGrid, FileRecents, FileRows, FileToolbar, FolderPills } from './FileLists';
import type { FilePartsProps } from './FileParts';
import { useFileSelection, type FileBrowserState, type FileSelection } from './hooks';
import {
  fileName,
  folderOf,
  formatFileSize,
  indexFiles,
  recentFiles,
  searchFiles,
  sortFiles,
  type FileIndex,
  type FileItem,
} from './model';

const RECENTS_SHOWN = 10;

export interface FileBrowserProps<T extends FileItem> extends Omit<
  FilePartsProps<T>,
  'selection' | 'onOpen'
> {
  files: readonly T[];
  state: FileBrowserState;
  /** Opens a file; `list` is what it was opened from, for a viewer that moves through it. */
  onOpen: (file: T, list: readonly T[]) => void;
  /** What a folder reads as; its own name by default. */
  folderLabel?: (path: string) => string | undefined;
  /** Folders drawn after the rest, in this order. */
  lastFolders?: readonly string[];
  /** Folders shown even while no file is in them, as a tree that keeps an empty one does. */
  folders?: readonly string[];
  /** A file left out of recents and of a folder's "everything", though its own folder shows it. */
  isQuiet?: (file: T) => boolean;
  /** The time ages are told from; now by default. */
  now?: number;
  /** The name of the top of the tree. */
  rootLabel?: string;
  /** The items of the open folder's menu, for `Menu.Content`. */
  renderFolderActions?: (folder: string) => ReactNode;
  /** What can be done with the selected files. Absent, nothing can be selected. */
  renderSelectionActions?: (files: readonly T[], clear: () => void) => ReactNode;
  /**
   * A file to reveal: the browser opens at its folder with it highlighted, in view and focused,
   * and selects nothing, so a tap opens it. A new `nonce` reveals the same path again.
   */
  openAt?: { path: string; nonce?: number } | null;
}

/** How long a revealed file stays highlighted when nothing else lets it go. */
const REVEAL_MS = 4000;

/**
 * Once per ask: the file's folder, then its row or tile in the middle of the view and focused. The
 * highlight goes on the next press or key in the browser, in another folder, or after a while.
 */
function useReveal(
  openAt: FileBrowserProps<FileItem>['openAt'],
  setFolder: (folder: string) => void,
  folder: string,
  root: RefObject<HTMLDivElement | null>
) {
  const [revealed, setRevealed] = useState<{ path: string; ask?: number } | null>(null);
  const path = openAt?.path ?? null;
  const ask = openAt?.nonce;
  // Held, so a caller's `setFolder` made anew each render asks for nothing again.
  const toFolder = useRef(setFolder);
  useLayoutEffect(() => {
    toFolder.current = setFolder;
  }, [setFolder]);
  useEffect(() => {
    if (path === null) return;
    toFolder.current(folderOf(path));
    setRevealed({ path, ask });
  }, [path, ask]);
  useEffect(() => {
    if (revealed !== null && folderOf(revealed.path) !== folder) setRevealed(null);
  }, [revealed, folder]);
  useEffect(() => {
    if (revealed === null) return;
    const node = root.current?.querySelector<HTMLElement>('[data-revealed]');
    node?.scrollIntoView({ block: 'center' });
    node?.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    const timer = window.setTimeout(() => setRevealed(null), REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [revealed, root]);
  const letGo = () => {
    if (revealed !== null) setRevealed(null);
  };
  return { revealed: revealed?.path ?? null, letGo };
}

const countOf = (files: readonly FileItem[]) =>
  `${files.length} ${files.length === 1 ? 'file' : 'files'} • ${formatFileSize(
    files.reduce((sum, file) => sum + file.size, 0)
  )}`;

/** A folder and each one above it, from the top. */
function pathTo(folder: string, rootLabel: string, labelOf?: (path: string) => string | undefined) {
  const parts = folder.split('/');
  return [
    { id: '', label: rootLabel },
    ...parts.map((part, index) => {
      const id = parts.slice(0, index + 1).join('/');
      return { id, label: labelOf?.(id) ?? part };
    }),
  ];
}

function FolderPath({
  folder,
  rootLabel,
  labelOf,
  onOpen,
  actions,
}: {
  folder: string;
  rootLabel: string;
  labelOf?: (path: string) => string | undefined;
  onOpen: (folder: string) => void;
  actions?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-0.5">
      <IconButton
        variant="ghost"
        color="neutral"
        size="sm"
        icon={ChevronLeft}
        label="Up one folder"
        onClick={() => onOpen(folderOf(folder))}
      />
      <Breadcrumbs label="Folder" items={pathTo(folder, rootLabel, labelOf)} onSelect={onOpen} />
      {Boolean(actions) && (
        <Menu>
          <Menu.Trigger>
            <IconButton
              variant="ghost"
              color="neutral"
              size="sm"
              icon={EllipsisVertical}
              label="Folder actions"
            />
          </Menu.Trigger>
          <Menu.Content>{actions}</Menu.Content>
        </Menu>
      )}
    </div>
  );
}

/** While a selection is live, what can be done with it, in place of where the list is. */
function SelectionBar<T extends FileItem>({
  selection,
  shown,
  paths,
  renderSelectionActions,
}: {
  selection: FileSelection;
  shown: readonly T[];
  paths: readonly string[];
  renderSelectionActions: NonNullable<FileBrowserProps<T>['renderSelectionActions']>;
}) {
  return (
    <SelectionToolbar
      count={selection.selected.size}
      noun={['file', 'files']}
      onCancel={selection.clear}
      hint={
        selection.selected.size < shown.length ? (
          <Button
            size="sm"
            variant="ghost"
            color="neutral"
            aria-label={`Select all ${shown.length}`}
            onClick={() => selection.selectAll(paths)}
          >
            All {shown.length}
          </Button>
        ) : undefined
      }
      actions={renderSelectionActions(
        shown.filter((file) => selection.selected.has(file.path)),
        selection.clear
      )}
    />
  );
}

/** What the browser lists now, given where it is, what is asked and how it is ordered. */
function useListing<T extends FileItem>(
  files: readonly T[],
  index: FileIndex<T>,
  folder: string,
  state: FileBrowserState,
  isQuiet: ((file: T) => boolean) | undefined
) {
  const searching = state.query.trim() !== '';
  const direct = index.filesIn(folder);
  // A folder holding only folders still shows what is in it, so no tap lands on nothing.
  const beneath = direct.length === 0 && !searching;
  const listed = useMemo(() => {
    if (searching) return searchFiles(files, state.query);
    if (!beneath) return direct;
    const all = index.beneath(folder);
    return isQuiet ? all.filter((file) => !isQuiet(file)) : all;
  }, [searching, files, state.query, beneath, direct, index, folder, isQuiet]);
  const ordered = useMemo(() => sortFiles(listed, state.sort), [listed, state.sort]);
  const recents = useMemo(() => {
    if (folder !== '' || searching) return [];
    const eligible = isQuiet ? files.filter((file) => !isQuiet(file)) : files;
    // A rail holding every file says nothing a list of them does not.
    return eligible.length > RECENTS_SHOWN ? recentFiles(eligible, RECENTS_SHOWN) : [];
  }, [folder, searching, files, isQuiet]);
  // Newest first under the recents, the list carries on from them rather than repeating them.
  const shown = useMemo(() => {
    if (!beneath || folder !== '' || state.sort !== 'newest') return ordered;
    const inRail = new Set(recents.map((file) => file.path));
    return ordered.filter((file) => !inRail.has(file.path));
  }, [ordered, beneath, folder, state.sort, recents]);
  return { searching, beneath, ordered, shown, recents };
}

/** What stands for an empty listing: a search that matched nothing, or a folder named to the
 * browser before any file was in it; `null` for a listing to draw. */
function emptyNote<T extends FileItem>(
  index: FileIndex<T>,
  folder: string,
  shown: readonly T[],
  query: string
): string | null {
  if (shown.length > 0) return null;
  if (query.trim() !== '') return `Nothing here matches “${query.trim()}”.`;
  return folder !== '' && index.foldersIn(folder).length === 0 ? 'This folder is empty.' : null;
}

export function FileBrowser<T extends FileItem>({
  files,
  state,
  onOpen,
  folderLabel,
  lastFolders,
  folders,
  isQuiet,
  now: givenNow,
  rootLabel = 'Files',
  renderFolderActions,
  renderSelectionActions,
  thumbnailOf,
  vectorOf,
  nameOf,
  renderActions,
  openAt,
}: FileBrowserProps<T>) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [openedAt] = useState(() => Date.now());
  const now = givenNow ?? openedAt;
  const index = useMemo(() => indexFiles(files, folders), [files, folders]);
  const folder = index.closest(state.folder);
  const { searching, beneath, ordered, shown, recents } = useListing(
    files,
    index,
    folder,
    state,
    isQuiet
  );
  const note = emptyNote(index, folder, shown, state.query);
  const paths = useMemo(() => shown.map((file) => file.path), [shown]);
  const { revealed, letGo } = useReveal(openAt, state.setFolder, folder, rootRef);
  const selection = useFileSelection(paths);
  const looks = { thumbnailOf, vectorOf, nameOf, renderActions };
  const view = state.view ?? 'list';
  const List = view === 'grid' && !searching ? FileGrid : FileRows;
  const summary = countOf(ordered);
  return (
    // Captured, so any press or key inside lets a revealed file go before it acts.
    <div
      ref={rootRef}
      className="flex min-w-0 flex-col gap-3"
      onPointerDownCapture={letGo}
      onKeyDownCapture={letGo}
    >
      <SearchField
        label="Search files"
        placeholder="Search files"
        value={state.query}
        onValueChange={state.setQuery}
      />
      <FileRecents files={recents} now={now} {...looks} onOpen={(file) => onOpen(file, recents)} />
      {/* A scroll container sticks at the inner edge of its padding, so `top-0` leaves its 1rem pad
          (Drawer, SidePanel, Dialog.Body) for rows to show through. This sticks at the visible top
          and pads its own 1rem instead; `-mt-3` takes back the column's gap, so it rests unmoved. */}
      <div className="sticky -top-4 z-10 -mx-1 -mt-3 flex min-w-0 flex-col gap-1 bg-surface-page px-1 pt-4 pb-1">
        {selection.selecting && renderSelectionActions ? (
          <SelectionBar
            selection={selection}
            shown={shown}
            paths={paths}
            renderSelectionActions={renderSelectionActions}
          />
        ) : (
          <>
            {!searching && folder !== '' && (
              <FolderPath
                folder={folder}
                rootLabel={rootLabel}
                labelOf={folderLabel}
                onOpen={state.setFolder}
                actions={renderFolderActions?.(folder)}
              />
            )}
            {!searching && (
              <FolderPills
                folders={index.foldersIn(folder)}
                onOpen={state.setFolder}
                labelOf={folderLabel}
                last={lastFolders}
              />
            )}
            <FileToolbar
              summary={
                beneath && folder !== ''
                  ? `Everything in ${folderLabel?.(folder) ?? fileName(folder)}: ${summary}`
                  : summary
              }
              sort={state.sort}
              onSortChange={state.setSort}
              view={view}
              onViewChange={state.setView}
            />
          </>
        )}
      </div>
      {note !== null ? (
        <p className="text-sm text-neutral-11">{note}</p>
      ) : (
        <List
          files={shown}
          listKey={`${folder}\u0000${state.query}\u0000${state.sort}`}
          now={now}
          showFolder={searching || beneath}
          revealed={revealed}
          {...looks}
          onOpen={(file) => onOpen(file, shown)}
          selection={
            renderSelectionActions
              ? {
                  selecting: selection.selecting,
                  isSelected: (file) => selection.selected.has(file.path),
                  onToggle: (file) => selection.toggle(file.path),
                  onExtend: (file) => selection.extendTo(file.path, paths),
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
