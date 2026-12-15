/**
 * Many files folded into a card, as a reply's steps are: closed, a face each, newest first, as many
 * as fit with a count of the rest, over one line saying what they are; open, their list.
 */

import { DisclosureCard } from '../components/DisclosureCard';
import { useFitCount } from '../hooks/useFitCount';
import { CompactFileList, type CompactFileListProps } from './FileLists';
import { FileFace } from './FileParts';
import type { FileItem } from './model';

/** A face is 32px with 4px between faces. */
const FACES = { markPx: 32, gapPx: 4 };

export interface FileStackCardProps<T extends FileItem> extends CompactFileListProps<T> {
  /** What the files are, counted, such as "14 pictures": the card's name. */
  summary: string;
  /** The line under the faces while closed; the summary when absent. */
  preview?: string;
  defaultOpen?: boolean;
}

function FaceStack<T extends FileItem>({
  files,
  keyOf,
  thumbnailOf,
  vectorOf,
  toneOf,
}: Pick<CompactFileListProps<T>, 'files' | 'keyOf' | 'thumbnailOf' | 'vectorOf' | 'toneOf'>) {
  const newestFirst = [...files].reverse();
  const { ref, shown } = useFitCount<HTMLSpanElement>(newestFirst.length, FACES);
  const hidden = newestFirst.length - shown;
  return (
    <span ref={ref} aria-hidden className="flex w-full min-w-0 items-center gap-1 py-0.5">
      {newestFirst.slice(0, shown).map((file) => (
        <FileFace
          key={keyOf?.(file) ?? file.path}
          file={file}
          thumbnailOf={thumbnailOf}
          vectorOf={vectorOf}
          gone={toneOf?.(file) === 'gone'}
          className="size-8 shrink-0 overflow-hidden rounded-control"
        />
      ))}
      {hidden > 0 && (
        <span className="grid h-8 shrink-0 place-items-center rounded-control bg-surface-control px-2 text-xs text-neutral-11">
          +{hidden}
        </span>
      )}
    </span>
  );
}

export function FileStackCard<T extends FileItem>({
  summary,
  preview,
  defaultOpen,
  limit = 12,
  ...list
}: FileStackCardProps<T>) {
  return (
    <DisclosureCard
      label={
        <>
          <span className="sr-only">{summary}</span>
          <FaceStack {...list} />
        </>
      }
      preview={preview ?? summary}
      defaultOpen={defaultOpen}
    >
      <div className="mb-2 border-t border-border-structural pt-1">
        <CompactFileList limit={limit} {...list} />
      </div>
    </DisclosureCard>
  );
}
