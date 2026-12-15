/** Pure record-row ceiling check, pinned by test/height-check.test.ts. */

/**
 * The 44px design height plus headroom: a derived ceiling, not a measurement.
 * It is not 44, which would fail any row that grew by a pixel.
 */
export const MAX_RECORD_HEIGHT = 52;

export interface HeightRecord {
  height: number;
}

export function checkRecordHeightCeiling(
  records: HeightRecord[],
  _viewportWidth: number,
  ceilingPx: number
): HeightRecord[] {
  return records.filter((r) => r.height > ceilingPx);
}

export function formatCeilingViolations(
  records: HeightRecord[],
  ceilingPx: number,
  viewportWidth = 390
): string[] {
  return records.map(
    (r) =>
      `record row ${r.height}px exceeds the ${ceilingPx}px ceiling (viewport ${viewportWidth}px)`
  );
}
