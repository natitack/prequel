/**
 * The provenance `config/app-icons.lock.json` keeps per raster.
 */

export interface IconLockEntry {
  readonly svgSha256: string;
  readonly fileSha256: string;
}

/** Whether the raster on disk still matches its SVG; sharp rasterizes differently per machine. */
export function rasterIsCurrent(
  entry: IconLockEntry | undefined,
  svgSha256: string,
  fileSha256: string | null
): boolean {
  return (
    entry !== undefined &&
    fileSha256 !== null &&
    entry.svgSha256 === svgSha256 &&
    entry.fileSha256 === fileSha256
  );
}
