/** The gesture arithmetic, pure: no React or DOM, so `./press` imports cleanly in node. */

/** Below ~300ms a tap reads as a hold; above ~500ms the gesture feels like a wait. */
export const HOLD_MS = 380;

/** Lets a scroll that starts on a card cancel a hold before its timer fires. */
export const MOVE_TOLERANCE_PX = 10;

export const REPEAT_START_MS = 400;

export const REPEAT_FLOOR_MS = 55;

const REPEAT_DECAY = 0.7;

export function nextRepeatDelay(current: number): number {
  return Math.max(REPEAT_FLOOR_MS, current * REPEAT_DECAY);
}

export interface PressState {
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
  held: boolean;
}

export function beginPress(pointerId: number, x: number, y: number): PressState {
  return { pointerId, startX: x, startY: y, moved: false, held: false };
}

export function exceedsTolerance(press: PressState, x: number, y: number): boolean {
  return (
    Math.abs(x - press.startX) > MOVE_TOLERANCE_PX || Math.abs(y - press.startY) > MOVE_TOLERANCE_PX
  );
}

// A fired hold is `'none'` on release, so it never also taps.
export type ReleaseOutcome = 'tap' | 'none';

export function releaseOutcome(press: PressState): ReleaseOutcome {
  if (press.held || press.moved) return 'none';
  return 'tap';
}
