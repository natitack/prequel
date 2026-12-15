import { useState } from 'react';
import { Button } from '@workers/react-ui';
import { FileGallery, indexFiles } from '@workers/react-ui/files';
import { LARGE_WORKSPACE, pictureOf, type LabFile } from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single' };

const files = indexFiles(LARGE_WORKSPACE).filesIn('kawaii/png').slice(0, 24);

/** Moves through the list it was opened from: buttons, arrow keys, and a swipe. */
export function Default() {
  const [file, setFile] = useState<LabFile | null>(files[3]);
  return (
    <>
      <Button variant="outline" onClick={() => setFile(files[3])}>
        Open a picture
      </Button>
      <FileGallery
        files={files}
        file={file}
        onFileChange={setFile}
        renderPreview={(shown) => (
          <img
            src={pictureOf(shown)}
            alt={shown.path}
            className="max-h-[70vh] w-full rounded-control bg-surface-control object-contain"
          />
        )}
      />
    </>
  );
}
