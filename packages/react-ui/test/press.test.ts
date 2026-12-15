// @vitest-environment node
/** The gesture arithmetic, tested without a DOM; the decisions live in `src/lib/press.ts`. */

import { describe, it, expect } from 'vitest';
import {
  HOLD_MS,
  MOVE_TOLERANCE_PX,
  REPEAT_FLOOR_MS,
  REPEAT_START_MS,
  beginPress,
  exceedsTolerance,
  nextRepeatDelay,
  releaseOutcome,
} from '../src/lib/press';

describe('the hold threshold', () => {
  it('sits in the band where a tap is not a hold and a hold is not a wait', () => {
    // The bounds are design decisions: a tap reads as a hold below ~300ms, a wait above ~500ms.
    expect(HOLD_MS).toBeGreaterThanOrEqual(300);
    expect(HOLD_MS).toBeLessThanOrEqual(500);
  });
});

describe('exceedsTolerance', () => {
  const press = beginPress(1, 100, 100);

  it('permits a wobble', () => {
    expect(exceedsTolerance(press, 100, 100)).toBe(false);
    expect(exceedsTolerance(press, 100 + MOVE_TOLERANCE_PX, 100)).toBe(false);
    expect(exceedsTolerance(press, 100, 100 - MOVE_TOLERANCE_PX)).toBe(false);
  });

  it('cancels once the pointer leaves the circle, in either axis and either sign', () => {
    // The vertical case stops a scroll that starts on a card from selecting it.
    expect(exceedsTolerance(press, 100 + MOVE_TOLERANCE_PX + 1, 100)).toBe(true);
    expect(exceedsTolerance(press, 100 - MOVE_TOLERANCE_PX - 1, 100)).toBe(true);
    expect(exceedsTolerance(press, 100, 100 + MOVE_TOLERANCE_PX + 1)).toBe(true);
    expect(exceedsTolerance(press, 100, 100 - MOVE_TOLERANCE_PX - 1)).toBe(true);
  });
});

describe('beginPress', () => {
  it('starts neither moved nor held, and remembers the pointer that owns it', () => {
    expect(beginPress(7, 12, 34)).toEqual({
      pointerId: 7,
      startX: 12,
      startY: 34,
      moved: false,
      held: false,
    });
  });
});

describe('releaseOutcome', () => {
  it('is a tap when the pointer neither moved nor was held', () => {
    expect(releaseOutcome(beginPress(1, 0, 0))).toBe('tap');
  });

  it('is NOTHING after a hold has already fired', () => {
    // The double-action bug: holding a card would both select it and expand it.
    expect(releaseOutcome({ ...beginPress(1, 0, 0), held: true })).toBe('none');
  });

  it('is nothing after a drag', () => {
    expect(releaseOutcome({ ...beginPress(1, 0, 0), moved: true })).toBe('none');
  });
});

describe('nextRepeatDelay', () => {
  it('ramps 400 → 280 → 196 → … and lands exactly on the floor', () => {
    const sequence: number[] = [];
    let delay = REPEAT_START_MS;
    for (let i = 0; i < 12; i++) {
      sequence.push(Math.round(delay));
      delay = nextRepeatDelay(delay);
    }
    expect(sequence.slice(0, 5)).toEqual([400, 280, 196, 137, 96]);
    expect(sequence.at(-1)).toBe(REPEAT_FLOOR_MS);
  });

  it('never goes below the floor, however long it is held', () => {
    let delay = REPEAT_START_MS;
    for (let i = 0; i < 500; i++) delay = nextRepeatDelay(delay);
    expect(delay).toBe(REPEAT_FLOOR_MS);
  });

  it('reaches full speed inside about a second and a half', () => {
    // Fast enough to serve +50 kg, slow enough to stop on a plate value.
    let delay = REPEAT_START_MS;
    let elapsed = 0;
    let steps = 0;
    while (delay > REPEAT_FLOOR_MS) {
      elapsed += delay;
      delay = nextRepeatDelay(delay);
      steps += 1;
    }
    expect(steps).toBeLessThanOrEqual(8);
    expect(elapsed).toBeLessThan(1500);
  });
});
