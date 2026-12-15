import { describe, expect, it } from 'vitest';
import { fitCount } from '../src/hooks/useFitCount';

const STEPS = { markPx: 24, gapPx: 4 };

describe('fitCount', () => {
  it('shows every mark that fits, with no count', () => {
    // 5 marks: 24 + 28 × 4 = 136px.
    expect(fitCount(136, 5, STEPS)).toBe(5);
  });

  it('leaves room for the count of the rest', () => {
    // At 200px, 6 marks (164px) and "+4" (31px and its gap) fit; 7 (192px) and "+3" do not.
    expect(fitCount(200, 10, STEPS)).toBe(6);
  });

  it('keeps one mark however narrow, and none of none', () => {
    expect(fitCount(10, 30, STEPS)).toBe(1);
    expect(fitCount(10, 0, STEPS)).toBe(0);
  });

  it('shows a few before it is measured', () => {
    expect(fitCount(0, 30, STEPS)).toBe(8);
    expect(fitCount(0, 30, { ...STEPS, unmeasured: 3 })).toBe(3);
    expect(fitCount(0, 2, STEPS)).toBe(2);
  });
});
