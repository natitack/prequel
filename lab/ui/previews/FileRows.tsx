import { FileRows, indexFiles } from '@workers/react-ui/files';
import { LARGE_WORKSPACE, NOW, pictureOf, vectorOf } from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single' };

const files = indexFiles(LARGE_WORKSPACE).filesIn('out/final');

/** What a folder draws: a line each, with size and day. A name too long truncates. */
export function Default() {
  return (
    <div className="w-full max-w-sm">
      <FileRows
        files={files}
        listKey="final"
        now={NOW}
        thumbnailOf={pictureOf}
        vectorOf={vectorOf}
        onOpen={() => undefined}
      />
    </div>
  );
}
