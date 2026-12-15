/** One file opened in a window, moving through the list it was opened from. */

import type { ReactNode } from 'react';
import { Lightbox } from '../components/Lightbox';
import { fileName, type FileItem } from './model';

export interface FileGalleryProps<T extends FileItem> {
  files: readonly T[];
  /** The one open; `null` closes it. */
  file: T | null;
  onFileChange: (file: T | null) => void;
  titleOf?: (file: T) => string;
  /** What the server sent decides how a file opens, which only the caller can read. */
  renderPreview: (file: T) => ReactNode;
  renderActions?: (file: T) => ReactNode;
}

export function FileGallery<T extends FileItem>({
  files,
  file,
  onFileChange,
  titleOf,
  renderPreview,
  renderActions,
}: FileGalleryProps<T>) {
  if (file === null) return null;
  // The same entry first, as a list may hold one path twice; else its path, in a list read again.
  const same = files.indexOf(file);
  const at = same !== -1 ? same : files.findIndex((entry) => entry.path === file.path);
  const previous = at > 0 ? files[at - 1] : undefined;
  const next = at !== -1 && at < files.length - 1 ? files[at + 1] : undefined;
  return (
    <Lightbox
      open
      onOpenChange={(open) => {
        if (!open) onFileChange(null);
      }}
      title={titleOf?.(file) ?? fileName(file.path)}
      position={at !== -1 && files.length > 1 ? `${at + 1} of ${files.length}` : undefined}
      onPrevious={previous ? () => onFileChange(previous) : undefined}
      onNext={next ? () => onFileChange(next) : undefined}
      actions={renderActions?.(file)}
    >
      {renderPreview(file)}
    </Lightbox>
  );
}
