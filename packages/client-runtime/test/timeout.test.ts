import { afterEach, describe, expect, it, vi } from 'vitest';
import { withTimeout } from '../src/api/timeout.js';

/** `AbortSignal.timeout`, made to fire when the test says. */
function controlledTimeout() {
  const clock = new AbortController();
  const spy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(clock.signal);
  return { fire: () => clock.abort(new DOMException('timed out', 'TimeoutError')), spy };
}

afterEach(() => vi.restoreAllMocks());

describe('withTimeout', () => {
  it('is the bound alone when there is no signal to join', () => {
    const { fire, spy } = controlledTimeout();
    const signal = withTimeout(undefined, 500);
    expect(spy).toHaveBeenCalledWith(500);
    expect(signal.aborted).toBe(false);
    fire();
    expect(signal.aborted).toBe(true);
  });

  it('aborts on the caller’s signal or on the bound, whichever comes first', () => {
    const first = controlledTimeout();
    const caller = new AbortController();
    const joined = withTimeout(caller.signal, 500);
    caller.abort();
    expect(joined.aborted).toBe(true);
    first.spy.mockRestore();

    const second = controlledTimeout();
    const still = new AbortController();
    const bounded = withTimeout(still.signal, 500);
    second.fire();
    expect(bounded.aborted).toBe(true);
    expect(still.signal.aborted).toBe(false);
  });

  describe('where AbortSignal.any is missing (Safari before 17.4)', () => {
    const any = AbortSignal.any;
    const without = () =>
      Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true });
    afterEach(() => Object.defineProperty(AbortSignal, 'any', { value: any, configurable: true }));

    it('still aborts on the bound, rather than dropping it', () => {
      without();
      const { fire } = controlledTimeout();
      const caller = new AbortController();
      const joined = withTimeout(caller.signal, 500);
      expect(joined).not.toBe(caller.signal);
      fire();
      expect(joined.aborted).toBe(true);
      expect((joined.reason as DOMException).name).toBe('TimeoutError');
    });

    it('follows the caller’s signal, aborted already or later', () => {
      without();
      controlledTimeout();
      const gone = withTimeout(AbortSignal.abort('gone'), 500);
      expect(gone.aborted).toBe(true);
      expect(gone.reason).toBe('gone');

      const caller = new AbortController();
      const later = withTimeout(caller.signal, 500);
      caller.abort('left');
      expect(later.reason).toBe('left');
    });
  });
});
