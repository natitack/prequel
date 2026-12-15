/**
 * Non-negative elapsed milliseconds, clamped at zero. `Date.now()` can step backwards
 * (NTP, Workers freezes), and a negative duration would reach every chart that reads it.
 */
export function clampedElapsed(startTimeMs: number): number {
  return Math.max(0, Date.now() - startTimeMs);
}
