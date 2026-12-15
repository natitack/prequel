import { Menu } from '@workers/react-ui';
import { FileTile } from '@workers/react-ui/files';
import { LARGE_WORKSPACE, SMALL_WORKSPACE, pictureOf } from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single' };

const [notes, , picture] = SMALL_WORKSPACE;
const long = LARGE_WORKSPACE.find((file) => file.path.includes('a-very-long-file-name'))!;

/** A picture's small copy, and the glyph and extension of a file that has none. */
export function Default() {
  return (
    <div className="flex gap-2">
      <FileTile
        file={picture}
        meta="1 h ago"
        thumbnailOf={pictureOf}
        onOpen={() => undefined}
        className="w-28"
      />
      <FileTile
        file={notes}
        meta="1 h ago"
        thumbnailOf={pictureOf}
        onOpen={() => undefined}
        className="w-28"
      />
    </div>
  );
}

/** A long name takes two lines, then an ellipsis. On a coarse pointer the menu ends the name. */
export function LongName() {
  return (
    <div className="flex gap-2">
      {[long, picture].map((file) => (
        <FileTile
          key={file.path}
          file={file}
          thumbnailOf={pictureOf}
          onOpen={() => undefined}
          renderActions={() => <Menu.Item>Download</Menu.Item>}
          className="w-28"
        />
      ))}
    </div>
  );
}
