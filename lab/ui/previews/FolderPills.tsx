import { FolderPills, indexFiles } from '@workers/react-ui/files';
import { FOLDER_LABELS, LARGE_WORKSPACE, LAST_FOLDERS } from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single' };

const folders = indexFiles(LARGE_WORKSPACE).foldersIn('');

/** The folders here, each with how many files it holds; those every tree has come last. */
export function Default() {
  return (
    <div className="w-full max-w-sm">
      <FolderPills
        folders={folders}
        onOpen={() => undefined}
        labelOf={(path) => FOLDER_LABELS[path]}
        last={LAST_FOLDERS}
      />
    </div>
  );
}

/** A long name is cut, never its count. */
export function LongName() {
  return (
    <div className="w-full max-w-sm">
      <FolderPills
        folders={[
          { path: 'experiments-with-a-name-that-runs-far-past-its-pill', count: 128, bytes: 1 },
          { path: 'a-second-long-folder-name-for-the-rail', count: 7, bytes: 1 },
          { path: 'out', count: 3, bytes: 1 },
        ]}
        onOpen={() => undefined}
      />
    </div>
  );
}
