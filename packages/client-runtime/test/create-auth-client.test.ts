import { afterEach, describe, it, expect, vi } from 'vitest';
import { createAppAuthClient } from '../src/auth/create-auth-client.js';

/** Plugin methods are Proxy-generated, so tests assert a usable client, not its shape. */
describe('createAppAuthClient', () => {
  it('builds a client exposing useSession', () => {
    const client = createAppAuthClient();
    expect(client).toBeTruthy();
    // `useSession` is a real function on the react client, so it is safe to assert.
    expect(typeof client.useSession).toBe('function');
  });

  it('returns distinct instances per call', () => {
    const a = createAppAuthClient();
    const b = createAppAuthClient();
    expect(a).not.toBe(b);
  });

  describe('a session request that never answers', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('is abandoned at the bound even when the caller brings its own signal', async () => {
      // The bound must be on the signal: better-fetch arms its `timeout` only without one.
      const clock = new AbortController();
      const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(clock.signal);
      const seen: AbortSignal[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(
          (_url: string, init: RequestInit) =>
            new Promise((_resolve, reject) => {
              const signal = init.signal as AbortSignal;
              seen.push(signal);
              signal.addEventListener('abort', () => reject(signal.reason as Error));
            })
        )
      );
      const client = createAppAuthClient();
      const caller = new AbortController();
      const answer = client.$fetch('/get-session', { method: 'GET', signal: caller.signal });

      await vi.waitFor(() => expect(seen).toHaveLength(1));
      expect(timeout).toHaveBeenCalledWith(15_000);
      expect(seen[0]).not.toBe(caller.signal);
      clock.abort(new DOMException('timed out', 'TimeoutError'));

      await expect(answer).rejects.toMatchObject({ name: 'TimeoutError' });
      expect(caller.signal.aborted).toBe(false);
    });
  });
});
