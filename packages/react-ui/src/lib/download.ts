/** Browser file saving: DOM-only, so it lives here rather than in `@workers/shared`. */

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;

  // Appended before clicking: some browsers ignore a click on a detached anchor.
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  // Revoke on a later macrotask: a synchronous revoke races the browser's read of a large blob.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// eslint-disable-next-line no-control-regex -- C0 controls are invalid in filenames
const UNSAFE_FILENAME = /[\x00-\x1f<>:"/\\|?*]+/g;
const MAX_STEM = 80;

/** Falls back to `fallback` when nothing survives, so a title never yields a bare `.pdf`. */
export function toFilenameStem(title: string | undefined, fallback: string): string {
  const stem = (title ?? '')
    .replace(UNSAFE_FILENAME, '')
    .replace(/^[.\s]+/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .slice(0, MAX_STEM)
    .replace(/-+$/, '');

  return stem === '' ? fallback : stem;
}
