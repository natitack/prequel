import { describe, it, expect } from 'vitest';
import { streamSseEvents } from '../src/sse/stream';

type Ev = { type: string; content?: string };

function bodyOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
}

const parseJson = (payload: string): Ev | null => {
  try {
    return JSON.parse(payload) as Ev;
  } catch {
    return null;
  }
};

async function collect(gen: AsyncGenerator<Ev>): Promise<Ev[]> {
  const out: Ev[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

describe('streamSseEvents', () => {
  it('parses data: events and buffers partial frames across chunks', async () => {
    const body = bodyOf([
      'data: {"type":"text","content":"a"}\ndata: {"type":"te',
      'xt","content":"b"}\n',
    ]);
    expect(await collect(streamSseEvents(body, parseJson))).toEqual([
      { type: 'text', content: 'a' },
      { type: 'text', content: 'b' },
    ]);
  });

  it('tolerates data: with no space and skips comments, blanks, and [DONE]', async () => {
    const body = bodyOf([': keepalive\n\ndata:{"type":"done"}\ndata: [DONE]\n']);
    expect(await collect(streamSseEvents(body, parseJson))).toEqual([{ type: 'done' }]);
  });

  it('skips malformed payloads (parse returns null)', async () => {
    const body = bodyOf(['data: not-json\ndata: {"type":"text"}\n']);
    expect(await collect(streamSseEvents(body, parseJson))).toEqual([{ type: 'text' }]);
  });

  it('releases the reader lock when the consumer breaks out early', async () => {
    const body = bodyOf(['data: {"type":"done"}\ndata: {"type":"text"}\n']);
    for await (const e of streamSseEvents(body, parseJson)) {
      if (e.type === 'done') break;
    }
    // A second getReader() throws if the lock was never released.
    expect(() => body.getReader()).not.toThrow();
  });
});
