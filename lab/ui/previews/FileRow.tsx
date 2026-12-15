import { FilePlus, Trash2 } from 'lucide-react';
import { Menu } from '@workers/react-ui';
import { FileRow } from '@workers/react-ui/files';
import { LARGE_WORKSPACE, SMALL_WORKSPACE, pictureOf } from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

const [notes, , picture] = SMALL_WORKSPACE;
const long = LARGE_WORKSPACE.find((file) => file.path.includes('a-very-long-file-name'))!;

/** A picture's small copy, and the glyph for a file that has none. */
export function Default() {
  return (
    <div className="flex w-full max-w-sm flex-col">
      <FileRow file={picture} meta="650 KB" thumbnailOf={pictureOf} onOpen={() => undefined} />
      <FileRow file={notes} meta="412 bytes" thumbnailOf={pictureOf} onOpen={() => undefined} />
    </div>
  );
}

/** Compact, beside other things: what happened to each as a badge, and a gone one faded. */
export function Compact() {
  return (
    <div className="flex w-full max-w-sm flex-col">
      <FileRow
        file={picture}
        density="compact"
        badge={FilePlus}
        meta="New · out · 650 KB"
        thumbnailOf={pictureOf}
        onOpen={() => undefined}
      />
      <FileRow
        file={notes}
        density="compact"
        badge={Trash2}
        tone="gone"
        meta="Deleted"
        thumbnailOf={pictureOf}
        onOpen={() => undefined}
      />
    </div>
  );
}

/** A long name takes two lines, then an ellipsis, the whole of it in its title; compact, one. */
export function LongName() {
  return (
    <div className="flex w-full max-w-sm flex-col">
      <FileRow
        file={long}
        meta="812 KB"
        thumbnailOf={pictureOf}
        onOpen={() => undefined}
        renderActions={() => <Menu.Item>Download</Menu.Item>}
      />
      <FileRow
        file={long}
        density="compact"
        meta="New · out/final · 812 KB"
        thumbnailOf={pictureOf}
        onOpen={() => undefined}
      />
    </div>
  );
}
