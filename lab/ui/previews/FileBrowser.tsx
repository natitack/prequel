import Download from 'lucide-react/dist/esm/icons/download.mjs';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2.mjs';
import { useState } from 'react';
import { Button, Menu } from '@workers/react-ui';
import { FileBrowser, FileGallery, useFileBrowserState } from '@workers/react-ui/files';
import {
  FOLDER_LABELS,
  LARGE_WORKSPACE,
  LAST_FOLDERS,
  NOW,
  SMALL_WORKSPACE,
  pictureOf,
  vectorOf,
  type LabFile,
} from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single', primaryStory: 'Large' };

const nameOf = (file: LabFile) => (file.zone === 'captures' ? 'Saved picture' : undefined);

function Browser({
  files,
  folder = '',
  openAt,
}: {
  files: readonly LabFile[];
  folder?: string;
  openAt?: { path: string; nonce: number };
}) {
  const state = useFileBrowserState();
  const [opened, setOpened] = useState<{ file: LabFile; list: readonly LabFile[] } | null>(null);
  const [at, setAt] = useState(folder);
  if (at !== state.folder && folder !== '' && state.folder === '') state.setFolder(at);
  return (
    <div className="w-full max-w-sm">
      <FileBrowser
        files={files}
        state={{
          ...state,
          setFolder: (next) => {
            setAt(next);
            state.setFolder(next);
          },
        }}
        now={NOW}
        openAt={openAt}
        thumbnailOf={pictureOf}
        vectorOf={vectorOf}
        nameOf={(file) => nameOf(file) ?? file.path.slice(file.path.lastIndexOf('/') + 1)}
        folderLabel={(path) => FOLDER_LABELS[path]}
        lastFolders={LAST_FOLDERS}
        folders={['.agents/skills']}
        isQuiet={(file) => file.zone === 'captures'}
        onOpen={(file, list) => setOpened({ file, list })}
        renderActions={() => (
          <>
            <Menu.Item>
              <Download aria-hidden className="size-4 shrink-0" />
              Download
            </Menu.Item>
            <Menu.Item tone="danger">
              <Trash2 aria-hidden className="size-4 shrink-0" />
              Delete
            </Menu.Item>
          </>
        )}
        renderSelectionActions={(_, clear) => (
          <Button size="sm" variant="ghost" color="danger" leftIcon={Trash2} onClick={clear}>
            Delete
          </Button>
        )}
      />
      <FileGallery
        files={opened?.list ?? []}
        file={opened?.file ?? null}
        onFileChange={(file) => setOpened(file && opened ? { ...opened, file } : null)}
        renderPreview={(file) => (
          <img
            src={pictureOf(file) ?? vectorOf(file)}
            alt={file.path}
            className="max-h-[70vh] w-full rounded-control bg-surface-control object-contain"
          />
        )}
      />
    </div>
  );
}

/** Thousands of files in dozens of folders: the top of the tree holds no files of its own. */
export function Large() {
  return <Browser files={LARGE_WORKSPACE} />;
}

/** One folder of 800 pictures, as rows that grow as it is scrolled; a grid is a tap away. */
export function FolderOfPictures() {
  return <Browser files={LARGE_WORKSPACE} folder="kawaii/png" />;
}

/** Six folders deep: the steps above fold into a menu, and the top stays in reach. */
export function DeepFolder() {
  return <Browser files={LARGE_WORKSPACE} folder="renders/2026/11/01/morning/takes" />;
}

/** A handful, the size most workspaces are: too few for a rail of recents. */
export function Small() {
  return <Browser files={SMALL_WORKSPACE} />;
}

/**
 * Show in Files: the folder opens at a file past its first screenful, highlighted, in the middle of
 * the view and focused, with nothing selected, so a tap opens it. The highlight goes after a while.
 */
export function Revealed() {
  const [ask, setAsk] = useState(1);
  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      <Button size="sm" variant="outline" color="neutral" onClick={() => setAsk(ask + 1)}>
        Show in Files again
      </Button>
      <Browser
        files={LARGE_WORKSPACE}
        openAt={{ path: 'kawaii/png/045-strawberry.png', nonce: ask }}
      />
    </div>
  );
}
