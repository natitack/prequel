import { describe, expect, it } from 'vitest';

import {
  checkRecordHeightCeiling,
  formatCeilingViolations,
  MAX_RECORD_HEIGHT,
} from '../src/height-check';

describe('checkRecordHeightCeiling', () => {
  it('reports a violation when a record row exceeds the ceiling at 390px', () => {
    const violations = checkRecordHeightCeiling([{ height: 194 }], 390, MAX_RECORD_HEIGHT);
    expect(violations).toHaveLength(1);
  });

  it('reports no violation when a record row is at or below the ceiling at 390px', () => {
    const violations = checkRecordHeightCeiling(
      [{ height: MAX_RECORD_HEIGHT }],
      390,
      MAX_RECORD_HEIGHT
    );
    expect(violations).toHaveLength(0);
  });

  it('reports no violation when a record row is at the floor (44px) at 390px', () => {
    const violations = checkRecordHeightCeiling([{ height: 44 }], 390, MAX_RECORD_HEIGHT);
    expect(violations).toHaveLength(0);
  });

  it('reports violations regardless of viewport width — caller decides which widths to check', () => {
    const violations = checkRecordHeightCeiling([{ height: 999 }], 768, MAX_RECORD_HEIGHT);
    expect(violations).toHaveLength(1);
  });
});

describe('formatCeilingViolations', () => {
  it('formats a violating record row with its height and the ceiling', () => {
    const descriptions = formatCeilingViolations(
      checkRecordHeightCeiling([{ height: 194 }], 390, MAX_RECORD_HEIGHT),
      MAX_RECORD_HEIGHT
    );
    expect(descriptions).toEqual(['record row 194px exceeds the 52px ceiling (viewport 390px)']);
  });

  it('formats nothing for an empty violation set', () => {
    const descriptions = formatCeilingViolations([], MAX_RECORD_HEIGHT);
    expect(descriptions).toEqual([]);
  });
});
