/**
 * The rail of what changed last, the row of folders, a folder's files as a grid or rows, and a
 * short list of files that sits beside other things.
 */

import { type HTMLAttributes, type ReactNode, useMemo, useState } from 'react';
import { ArrowDownUp, Folder, LayoutGrid, List, type LucideIcon } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { IconButton } from '../components/IconButton';
import { Menu } from '../components/Menu';
import { ScrollRail } from '../components/ScrollRail';
import { cn } from '../lib/cn';
import { FileRow, FileTile, type FilePartsProps } from './FileParts';
import { useNearScreen, useShownFiles, type FileView } from './hooks';
import {
  fileName,
  formatFileAge,
  formatFileDate,
  formatFileSize,
  type FileItem,
  type FileSort,
  type FolderEntry,
} from './model';

export const fileGridVariants = cva(
  'grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-2 gap-y-3'
);

// The rails sit in a drawer that a sideways drag would otherwise dismiss.
const SWIPE_IGNORE = { 'data-base-ui-swipe-ignore': 'x' } as HTMLAttributes<HTMLDivElement>;

export interface FileRecentsProps<T extends FileItem> extends FilePartsProps<T> {
  files: readonly T[];
  /** The time ages are told from. */
  now: number;
  title?: string;
}

/** The last things to change, wherever they are. */
export function FileRecents<T extends FileItem>({
  files,
  now,
  title = 'Recent',
  ...parts
}: FileRecentsProps<T>) {
  if (files.length === 0) return null;
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-1.5">
      <h4 className="text-xs font-medium text-neutral-11">{title}</h4>
      <ScrollRail label={title} snap="start" gap="sm" controls {...SWIPE_IGNORE}>
        {files.map((file) => (
          <FileTile
            key={file.path}
            file={file}
            meta={formatFileAge(file.modTime, now)}
            className="w-28 shrink-0"
            {...parts}
          />
        ))}
      </ScrollRail>
    </section>
  );
}

export interface FolderPillsProps {
  folders: readonly FolderEntry[];
  onOpen: (path: string) => void;
  /** What a folder reads as; its own name by default. */
  labelOf?: (path: string) => string | undefined;
  /** Drawn after the rest, in this order: a place every tree has, not one anyone made. */
  last?: readonly string[];
  label?: string;
}

function inPillOrder(folders: readonly FolderEntry[], last: readonly string[]) {
  const rank = (path: string) => {
    const at = last.indexOf(path);
    return at === -1 ? -1 : at;
  };
  return [...folders].sort((a, b) => rank(a.path) - rank(b.path));
}

/** The folders of this folder, each with how many files it holds. */
export function FolderPills({
  folders,
  onOpen,
  labelOf,
  last = [],
  label = 'Folders',
}: FolderPillsProps) {
  if (folders.length === 0) return null;
  return (
    <ScrollRail label={label} snap="none" gap="sm" controls {...SWIPE_IGNORE}>
      {inPillOrder(folders, last).map((folder) => (
        <Chip
          key={folder.path}
          size="sm"
          icon={Folder}
          onClick={() => onOpen(folder.path)}
          className="max-w-56"
          trailing={<span className="text-neutral-11">{folder.count}</span>}
        >
          {labelOf?.(folder.path) ?? fileName(folder.path)}
        </Chip>
      ))}
    </ScrollRail>
  );
}

const SORTS: readonly { value: FileSort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'name', label: 'Name' },
  { value: 'largest', label: 'Largest' },
];

export interface FileToolbarProps {
  /** What is listed, in words: "66 files • 32.1 MB". */
  summary: string;
  sort: FileSort;
  onSortChange: (sort: FileSort) => void;
  view: FileView;
  onViewChange: (view: FileView) => void;
}

/** What the list below holds, and how it is ordered and drawn. */
export function FileToolbar({ summary, sort, onSortChange, view, onViewChange }: FileToolbarProps) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <p className="min-w-0 flex-1 truncate text-xs tabular-nums text-neutral-11">{summary}</p>
      <Menu>
        <Menu.Trigger>
          <IconButton
            variant="ghost"
            color="neutral"
            size="sm"
            icon={ArrowDownUp}
            label={`Sort: ${SORTS.find((entry) => entry.value === sort)?.label ?? sort}`}
          />
        </Menu.Trigger>
        <Menu.Content>
          <Menu.RadioGroup value={sort} onValueChange={(value: FileSort) => onSortChange(value)}>
            {SORTS.map((entry) => (
              <Menu.RadioItem key={entry.value} value={entry.value}>
                {entry.label}
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu>
      <IconButton
        variant="ghost"
        color="neutral"
        size="sm"
        icon={view === 'grid' ? List : LayoutGrid}
        label={view === 'grid' ? 'Show as a list' : 'Show as a grid'}
        onClick={() => onViewChange(view === 'grid' ? 'list' : 'grid')}
      />
    </div>
  );
}

export interface FileListProps<T extends FileItem> extends FilePartsProps<T> {
  files: readonly T[];
  /** Starts the list over at its first screenful: another folder, another order. */
  listKey: string;
  /** The time ages are told from. */
  now: number;
  /** A file's folder, shown beside it, for a list drawn from several. */
  showFolder?: boolean;
  label?: string;
  /** The path of a file to highlight; the list grows as far as it, however far down it is. */
  revealed?: string | null;
}

/** How many of `files` to show so `path` is among them. */
const reachOf = (files: readonly FileItem[], path: string | null | undefined) =>
  path ? files.findIndex((file) => file.path === path) + 1 : 0;

/** A button too, for a keyboard. Keyed by what is shown, so a tall screen keeps asking for more. */
function ShowMore({ rest, onShowMore }: { rest: number; onShowMore: () => void }) {
  const [node, setNode] = useState<Element | null>(null);
  useNearScreen(node, onShowMore);
  return (
    <div ref={setNode} className="flex justify-center py-2">
      <Button size="sm" variant="ghost" color="neutral" onClick={onShowMore}>
        Show more ({rest})
      </Button>
    </div>
  );
}

function metaOf(file: FileItem, now: number, showFolder: boolean): string {
  const at = file.path.lastIndexOf('/');
  const where = showFolder && at !== -1 ? `${file.path.slice(0, at)} • ` : '';
  return `${where}${formatFileSize(file.size)} • ${formatFileDate(file.modTime, now)}`;
}

/** Squares with their names, growing as they near the screen. */
export function FileGrid<T extends FileItem>({
  files,
  listKey,
  now: _now,
  showFolder: _showFolder,
  label = 'Files',
  revealed,
  ...parts
}: FileListProps<T>) {
  const { shown, rest, showMore } = useShownFiles(files, listKey, reachOf(files, revealed));
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ul aria-label={label} className={fileGridVariants()}>
        {shown.map((file) => (
          <li key={file.path} className="min-w-0">
            <FileTile file={file} offscreen="skip" revealed={file.path === revealed} {...parts} />
          </li>
        ))}
      </ul>
      {rest > 0 && <ShowMore key={shown.length} rest={rest} onShowMore={showMore} />}
    </div>
  );
}

/** A line each, with size and date, growing as they near the screen. */
export function FileRows<T extends FileItem>({
  files,
  listKey,
  now,
  showFolder = false,
  label = 'Files',
  revealed,
  ...parts
}: FileListProps<T>) {
  const { shown, rest, showMore } = useShownFiles(files, listKey, reachOf(files, revealed));
  const metas = useMemo(
    () => new Map(shown.map((file) => [file.path, metaOf(file, now, showFolder)])),
    [shown, now, showFolder]
  );
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ul aria-label={label} className={cn('flex min-w-0 flex-col')}>
        {shown.map((file) => (
          <li key={file.path} className="min-w-0">
            <FileRow
              file={file}
              meta={metas.get(file.path)}
              revealed={file.path === revealed}
              {...parts}
            />
          </li>
        ))}
      </ul>
      {rest > 0 && <ShowMore key={shown.length} rest={rest} onShowMore={showMore} />}
    </div>
  );
}

export interface CompactFileListProps<T extends FileItem> extends FilePartsProps<T> {
  files: readonly T[];
  /** Names the list. */
  label: string;
  /** Rows shown before the rest fold under a button. */
  limit?: number;
  /** A file's identity in the list; its path by default, though one file may be listed twice. */
  keyOf?: (file: T) => string;
  /** The line under a file's name. */
  metaOf?: (file: T) => string | undefined;
  /** What happened to a file, as a glyph on the corner of its face. */
  badgeOf?: (file: T) => LucideIcon | undefined;
  toneOf?: (file: T) => 'gone' | undefined;
  /** Drawn after the rows: a group that folds on its own, such as the files only read. */
  footer?: ReactNode;
}

/**
 * A few files beside other things, as a reply's are: compact rows, the first `limit` of them, and
 * the rest on asking. One past the limit is shown whole, since a button is no shorter than a row.
 */
export function CompactFileList<T extends FileItem>({
  files,
  label,
  limit = 4,
  keyOf,
  metaOf,
  badgeOf,
  toneOf,
  footer,
  ...parts
}: CompactFileListProps<T>) {
  const [open, setOpen] = useState(false);
  const folds = files.length > limit + 1;
  const shown = folds && !open ? files.slice(0, limit) : files;
  if (files.length === 0 && footer === undefined) return null;
  return (
    <div className="flex min-w-0 flex-col">
      {shown.length > 0 && (
        <ul aria-label={label} className="flex min-w-0 flex-col">
          {shown.map((file) => (
            <li key={keyOf?.(file) ?? file.path} className="min-w-0">
              <FileRow
                file={file}
                density="compact"
                meta={metaOf?.(file)}
                badge={badgeOf?.(file)}
                tone={toneOf?.(file)}
                {...parts}
              />
            </li>
          ))}
        </ul>
      )}
      {folds && (
        <Button
          size="sm"
          variant="ghost"
          color="neutral"
          className="self-start"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Show fewer' : `Show ${files.length - limit} more`}
        </Button>
      )}
      {footer}
    </div>
  );
}
