import Copy from 'lucide-react/dist/esm/icons/copy.mjs';
import FilePlus from 'lucide-react/dist/esm/icons/file-plus.mjs';
import FolderPlus from 'lucide-react/dist/esm/icons/folder-plus.mjs';
import Pencil from 'lucide-react/dist/esm/icons/pencil.mjs';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2.mjs';
import { useEffect, useState } from 'react';
import { Button, Menu } from '@workers/react-ui';
import {
  FileTree,
  useFileTreeState,
  type FileTreeEdit,
  type FileTreeTarget,
} from '@workers/react-ui/files';
import {
  FOLDER_LABELS,
  LARGE_WORKSPACE,
  LAST_FOLDERS,
  SMALL_WORKSPACE,
  type LabFile,
} from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single', primaryStory: 'Workspace', minHeight: 640 };

function menuFor(target: FileTreeTarget<LabFile>, edit: (next: FileTreeEdit) => void) {
  const folder = target.kind === 'folder' ? target.path : target.kind === 'root' ? '' : null;
  return (
    <>
      {folder !== null && (
        <>
          <Menu.Item onClick={() => edit({ kind: 'create', what: 'file', in: folder })}>
            <FilePlus aria-hidden className="size-4 shrink-0" />
            New file
          </Menu.Item>
          <Menu.Item onClick={() => edit({ kind: 'create', what: 'folder', in: folder })}>
            <FolderPlus aria-hidden className="size-4 shrink-0" />
            New folder
          </Menu.Item>
        </>
      )}
      {target.kind !== 'root' && (
        <>
          <Menu.Item>
            <Copy aria-hidden className="size-4 shrink-0" />
            Copy path
          </Menu.Item>
          <Menu.Item
            onClick={() =>
              edit({
                kind: 'rename',
                path: target.kind === 'file' ? target.file.path : target.path,
                isFolder: target.kind === 'folder',
              })
            }
          >
            <Pencil aria-hidden className="size-4 shrink-0" />
            Rename
          </Menu.Item>
          <Menu.Separator />
          <Menu.Item tone="danger">
            <Trash2 aria-hidden className="size-4 shrink-0" />
            Delete
          </Menu.Item>
        </>
      )}
    </>
  );
}

function Tree({
  files = LARGE_WORKSPACE,
  open = [],
  query = '',
  editing: initial = null,
  openAt,
  droppable = false,
}: {
  files?: readonly LabFile[];
  open?: readonly string[];
  query?: string;
  editing?: FileTreeEdit | null;
  openAt?: { path: string; nonce: number };
  droppable?: boolean;
}) {
  const state = useFileTreeState();
  const [editing, setEditing] = useState<FileTreeEdit | null>(initial);
  const [made, setMade] = useState<readonly string[]>([]);
  const [added, setAdded] = useState<readonly LabFile[]>([]);
  const { openFolder, setQuery } = state;
  // The story's starting place, set once: what the reader opens or closes after is theirs.
  const [start] = useState({ open, query });
  useEffect(() => {
    for (const folder of start.open) openFolder(folder);
    if (start.query !== '') setQuery(start.query);
  }, [start, openFolder, setQuery]);
  return (
    <div className="flex h-[36rem] w-full max-w-sm flex-col rounded-surface border border-border-structural p-2">
      <FileTree
        files={[...files, ...added]}
        state={state}
        label="Files"
        folders={['.agents/skills', ...made]}
        folderLabel={(path) => FOLDER_LABELS[path]}
        lastFolders={LAST_FOLDERS}
        nameOf={(file) =>
          file.zone === 'captures'
            ? 'Saved picture'
            : file.path.slice(file.path.lastIndexOf('/') + 1)
        }
        isQuiet={(file) => file.zone === 'captures'}
        onOpen={() => undefined}
        renderMenu={(target) => menuFor(target, setEditing)}
        renderSelectionActions={(_, clear) => (
          <Button size="sm" variant="ghost" color="danger" leftIcon={Trash2} onClick={clear}>
            Delete
          </Button>
        )}
        editing={editing}
        editProblem={(_, name) => (name.includes('/') ? 'A name cannot hold a slash.' : null)}
        onEditCommit={(edit, name) => {
          if (edit.kind === 'create' && edit.what === 'folder')
            setMade((folders) => [...folders, edit.in === '' ? name : `${edit.in}/${name}`]);
          setEditing(null);
        }}
        onEditCancel={() => setEditing(null)}
        onKeyCommand={(command, target) => {
          if (command === 'rename' && target.kind !== 'root')
            setEditing({
              kind: 'rename',
              path: target.kind === 'file' ? target.file.path : target.path,
              isFolder: target.kind === 'folder',
            });
        }}
        openAt={openAt}
        empty="No files yet."
        onDropFiles={
          droppable
            ? (folder, dropped) =>
                setAdded((all) => [
                  ...all,
                  ...dropped.map((each) => ({
                    path: folder === '' ? each.name : `${folder}/${each.name}`,
                    size: each.size,
                    modTime: new Date().toISOString(),
                    zone: 'scratch' as const,
                  })),
                ])
            : undefined
        }
        canDropIn={(folder) => !/^(uploads|captures)(\/|$)/.test(folder)}
      />
    </div>
  );
}

/** Thousands of files, closed: right-click a row or the space under them, or press a row’s "⋯". */
export function Workspace() {
  return <Tree />;
}

/** Six folders deep, each level a step in with a guide line under its folder’s chevron. */
export function DeepFolder() {
  return <Tree open={['renders/2026/11/01/morning/takes']} />;
}

/** One folder of 800 pictures: rows are drawn as they near the screen. */
export function FolderOfPictures() {
  return <Tree open={['kawaii/png']} />;
}

/** A handful, the size most workspaces are, with the skills folder kept while it is empty. */
export function Small() {
  return <Tree files={SMALL_WORKSPACE} open={['.agents']} />;
}

/** A search draws each match under its folders, all open, so where it is stays in view. */
export function Searching() {
  return <Tree query="2x/00" />;
}

/** A rename in place: the name is selected up to its extension. */
export function Renaming() {
  return (
    <Tree
      files={SMALL_WORKSPACE}
      editing={{ kind: 'rename', path: SMALL_WORKSPACE[0].path, isFolder: false }}
    />
  );
}

/** A new file’s field at the top of the folder it goes in. */
export function Creating() {
  return <Tree files={SMALL_WORKSPACE} editing={{ kind: 'create', what: 'file', in: '' }} />;
}

/** Show in Files: every folder above it opens, and the file is marked, centred and focused. */
export function Revealed() {
  const [ask, setAsk] = useState(1);
  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      <Button size="sm" variant="outline" color="neutral" onClick={() => setAsk(ask + 1)}>
        Show in Files again
      </Button>
      <Tree openAt={{ path: 'kawaii/png/045-strawberry.png', nonce: ask }} />
    </div>
  );
}

/** Files dragged from the desktop onto a folder, a file or the space under them. */
export function Dropping() {
  return <Tree files={SMALL_WORKSPACE} open={['.agents']} droppable />;
}

/** An empty tree says so, and its space still offers a new file or folder. */
export function Empty() {
  return <Tree files={[]} />;
}
