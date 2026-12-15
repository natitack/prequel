/**
 * `signal`, aborted as well once `ms` have passed. `AbortSignal.any` is absent on Safari before
 * 17.4, where a controller joins them: dropping the bound would hang on a dead connection.
 */
export function withTimeout(signal: AbortSignal | null | undefined, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
  const joined = new AbortController();
  const follow = (source: AbortSignal) => {
    if (source.aborted) joined.abort(source.reason);
    else source.addEventListener('abort', () => joined.abort(source.reason), { once: true });
  };
  follow(signal);
  follow(timeout);
  return joined.signal;
}
