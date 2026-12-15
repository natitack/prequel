import { FileGrid, indexFiles } from '@workers/react-ui/files';
import { LARGE_WORKSPACE, NOW, pictureOf, vectorOf } from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single' };

const files = indexFiles(LARGE_WORKSPACE).filesIn('kawaii/png');

/** Asked for from the toolbar: squares that fit the width they are given, growing as scrolled. */
export function Default() {
  return (
    <div className="w-full max-w-sm">
      <FileGrid
        files={files}
        listKey="png"
        now={NOW}
        thumbnailOf={pictureOf}
        vectorOf={vectorOf}
        onOpen={() => undefined}
      />
    </div>
  );
}
