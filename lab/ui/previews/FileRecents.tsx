import { FileRecents, recentFiles } from '@workers/react-ui/files';
import { LARGE_WORKSPACE, NOW, pictureOf, vectorOf } from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single' };

/** The newest files, wherever they are. A rail on touch; buttons appear for a hovering pointer. */
export function Default() {
  return (
    <div className="w-full max-w-sm">
      <FileRecents
        files={recentFiles(LARGE_WORKSPACE, 10)}
        now={NOW}
        thumbnailOf={pictureOf}
        vectorOf={vectorOf}
        onOpen={() => undefined}
      />
    </div>
  );
}
