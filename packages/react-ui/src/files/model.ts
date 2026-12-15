/** The pure half of a file browser: folders read from paths, recents, search and sort. */

export interface FileItem {
  path: string;
  size: number;
  /** An ISO 8601 time, which sorts as text. */
  modTime: string;
}

export type FileSort = 'newest' | 'name' | 'largest';

export type FileKind = 'picture' | 'vector' | 'document' | 'data' | 'text' | 'model' | 'other';

const EXTENSIONS: Readonly<Record<FileKind, readonly string[]>> = {
  picture: ['png', 'jpg', 'jpeg', 'gif', 'webp'],
  vector: ['svg'],
  document: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'],
  data: ['json', 'csv', 'tsv', 'yaml', 'yml', 'xml', 'sqlite', 'db', 'parquet'],
  text: ['txt', 'md', 'html', 'css', 'js', 'ts', 'tsx', 'py', 'go', 'sh', 'log'],
  // A 3D model: shown in a model viewer, never read as text, though some formats are text.
  model: ['step', 'stp', 'stl', '3mf', 'fcstd', 'glb', 'brep', 'brp', 'iges', 'igs', 'obj'],
  other: [],
};

const KIND_OF = new Map(
  Object.entries(EXTENSIONS).flatMap(([kind, names]) =>
    names.map((name) => [name, kind as FileKind] as const)
  )
);

export const fileName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The folder a path sits in, `''` at the root. */
export const folderOf = (path: string): string => {
  const at = path.lastIndexOf('/');
  return at === -1 ? '' : path.slice(0, at);
};

export const fileExtension = (path: string): string => {
  const name = fileName(path);
  const at = name.lastIndexOf('.');
  return at <= 0 ? '' : name.slice(at + 1).toLowerCase();
};

/** What a name reads as. What the server sends still decides how a file opens. */
export const fileKind = (path: string): FileKind => KIND_OF.get(fileExtension(path)) ?? 'other';

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long ago, in words a tile has room for. A clock ahead of the server reads as just now. */
export function formatFileAge(modTime: string, now: number): string {
  const then = Date.parse(modTime);
  if (Number.isNaN(then)) return '';
  const age = now - then;
  if (age < MINUTE) return 'Just now';
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min ago`;
  if (age < DAY) return `${Math.floor(age / HOUR)} h ago`;
  if (age < 2 * DAY) return 'Yesterday';
  return formatFileDate(modTime, now);
}

/** The day a file last changed: "Jul 1", with the year when it is not this one. */
export function formatFileDate(modTime: string, now: number): string {
  const then = Date.parse(modTime);
  if (Number.isNaN(then)) return '';
  const sameYear = new Date(then).getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  }).format(then);
}

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const COMPARE: Readonly<Record<FileSort, (a: FileItem, b: FileItem) => number>> = {
  newest: (a, b) => b.modTime.localeCompare(a.modTime) || a.path.localeCompare(b.path),
  name: (a, b) =>
    names.compare(fileName(a.path), fileName(b.path)) || names.compare(a.path, b.path),
  largest: (a, b) => b.size - a.size || a.path.localeCompare(b.path),
};

export function sortFiles<T extends FileItem>(files: readonly T[], by: FileSort): T[] {
  return [...files].sort(COMPARE[by]);
}

/** The newest files, ties in path order: a run can write many within one second. */
export function recentFiles<T extends FileItem>(files: readonly T[], limit: number): T[] {
  return sortFiles(files, 'newest').slice(0, limit);
}

/** Every word in a file's path, in any case. An empty query matches nothing. */
export function searchFiles<T extends FileItem>(files: readonly T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return files.filter((file) => {
    const path = file.path.toLowerCase();
    return words.every((word) => path.includes(word));
  });
}

export interface FolderEntry {
  path: string;
  /** Every file beneath it, at any depth. */
  count: number;
  bytes: number;
}

interface FolderNode<T> extends FolderEntry {
  direct: T[];
  children: Set<string>;
}

export interface FileIndex<T extends FileItem> {
  has: (folder: string) => boolean;
  /** The files directly in a folder. */
  filesIn: (folder: string) => readonly T[];
  /** Every file at any depth under a folder. */
  beneath: (folder: string) => readonly T[];
  /** The folders directly in a folder, by name. */
  foldersIn: (folder: string) => readonly FolderEntry[];
  /** The deepest folder on the way to `folder` that still holds anything. */
  closest: (folder: string) => string;
}

/** The index of `files`, with `folders` listed even where no file is in them yet. */
export function indexFiles<T extends FileItem>(
  files: readonly T[],
  folders: readonly string[] = []
): FileIndex<T> {
  const nodes = new Map<string, FolderNode<T>>();
  const nodeAt = (path: string): FolderNode<T> => {
    let node = nodes.get(path);
    if (node === undefined) {
      node = { path, count: 0, bytes: 0, direct: [], children: new Set() };
      nodes.set(path, node);
    }
    return node;
  };
  for (const path of folders) {
    for (let folder = path; folder !== ''; folder = folderOf(folder)) {
      nodeAt(folder);
      nodeAt(folderOf(folder)).children.add(folder);
    }
  }
  for (const file of files) {
    let folder = folderOf(file.path);
    nodeAt(folder).direct.push(file);
    for (;;) {
      const node = nodeAt(folder);
      node.count += 1;
      node.bytes += file.size;
      if (folder === '') break;
      const parent = folderOf(folder);
      nodeAt(parent).children.add(folder);
      folder = parent;
    }
  }
  const beneath = (folder: string): readonly T[] => {
    if (folder === '') return files;
    const prefix = `${folder}/`;
    return files.filter((file) => file.path.startsWith(prefix));
  };
  return {
    has: (folder) => nodes.has(folder),
    filesIn: (folder) => nodes.get(folder)?.direct ?? [],
    beneath,
    foldersIn: (folder) =>
      [...(nodes.get(folder)?.children ?? [])]
        .sort((a, b) => names.compare(a, b))
        .map((path) => {
          const { count, bytes } = nodeAt(path);
          return { path, count, bytes };
        }),
    closest: (folder) => {
      let at = folder;
      while (at !== '' && !nodes.has(at)) at = folderOf(at);
      return at;
    },
  };
}

/** A row of a tree drawn open as far as `isOpen` says: a folder, or a file in an open one. */
export type TreeRow<T extends FileItem> = {
  path: string;
  /** From `0` at the top. With `posInSet`, from 1, where it is among the rows of its folder. */
  depth: number;
  setSize: number;
  posInSet: number;
} & ({ kind: 'folder'; open: boolean } | { kind: 'file'; file: T });

export interface TreeOrder {
  /** Folders drawn after the rest of theirs, in this order. */
  lastFolders?: readonly string[];
}

/**
 * The rows of `index` from the top, as a tree draws them: in each folder its folders by name, the
 * `lastFolders` after them, then its files by name. A closed folder's contents are left out.
 */
export function treeRows<T extends FileItem>(
  index: FileIndex<T>,
  isOpen: (folder: string) => boolean,
  { lastFolders = [] }: TreeOrder = {}
): TreeRow<T>[] {
  const rows: TreeRow<T>[] = [];
  const lastAt = (path: string) => lastFolders.indexOf(path);
  const walk = (folder: string, depth: number) => {
    const folders = index
      .foldersIn(folder)
      .map((entry) => entry.path)
      .sort((a, b) => lastAt(a) - lastAt(b));
    const files = [...index.filesIn(folder)].sort((a, b) =>
      names.compare(fileName(a.path), fileName(b.path))
    );
    const setSize = folders.length + files.length;
    folders.forEach((path, at) => {
      const open = isOpen(path);
      rows.push({ kind: 'folder', path, depth, setSize, posInSet: at + 1, open });
      if (open) walk(path, depth + 1);
    });
    files.forEach((file, at) => {
      rows.push({
        kind: 'file',
        path: file.path,
        file,
        depth,
        setSize,
        posInSet: folders.length + at + 1,
      });
    });
  };
  walk('', 0);
  return rows;
}

/** Every folder above `path`, from the top: where a tree must be open for it to be drawn. */
export const foldersAbove = (path: string): string[] => {
  const above: string[] = [];
  for (let folder = folderOf(path); folder !== ''; folder = folderOf(folder)) above.unshift(folder);
  return above;
};
