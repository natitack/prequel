/** Browser SSE reader for the streaming SPA clients: one buffered loop over a response body. */

/**
 * Yields parsed events from an SSE body. Buffers partial frames across chunks and skips comments,
 * blank lines and the `[DONE]` sentinel. The reader lock is released even on an early break.
 */
export async function* streamSseEvents<T>(
  body: ReadableStream<Uint8Array>,
  parse: (payload: string) => T | null
): AsyncGenerator<T> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(line.indexOf(':') + 1).trim();
        if (payload === '' || payload === '[DONE]') continue;
        const event = parse(payload);
        if (event !== null) yield event;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
