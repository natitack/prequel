/** Passthrough for non-JSON backend calls: signed, timed, and copying only allow-listed headers. */
import {
  identitySignatureFor,
  signGatewayRequest,
  type ServiceAuthEnv,
  type UserContext,
} from '@workers/shared';

// `stream` passes the body through as it arrives; `deadline` aborts the whole call after `ms`.
export type ForwardBody = { kind: 'stream' } | { kind: 'deadline'; ms: number };

export interface ForwardOptions {
  fetcher: Pick<Fetcher, 'fetch'>;
  request: Request;
  env: ServiceAuthEnv;
  userContext?: UserContext;
  body: ForwardBody;
  /** The response headers that reach the browser. Every other one is dropped. */
  headers: readonly string[];
  fixed?: Readonly<Record<string, string>>;
  /** `manual` hands a redirect to the browser, where the default follows it here. */
  redirect?: 'follow' | 'manual';
}

export async function forward(options: ForwardOptions): Promise<Response> {
  const { fetcher, request, env, userContext, body, headers, fixed = {}, redirect } = options;
  const signed = signGatewayRequest(
    request,
    env.GATEWAY_SECRET,
    env.WORKER_ID,
    userContext,
    await identitySignatureFor(env, request, env.WORKER_ID, userContext)
  );
  // `signGatewayRequest` rebuilds the Request, so a signal or redirect mode set before it is lost.
  const init: RequestInit = {
    ...(body.kind === 'deadline' ? { signal: AbortSignal.timeout(body.ms) } : {}),
    ...(redirect === undefined ? {} : { redirect }),
  };
  const response = await fetcher.fetch(
    Object.keys(init).length === 0 ? signed : new Request(signed, init)
  );
  const out = new Headers();
  for (const name of headers) {
    const value = response.headers.get(name);
    if (value !== null) out.set(name, value);
  }
  for (const [name, value] of Object.entries(fixed)) out.set(name, value);
  return new Response(response.body, { status: response.status, headers: out });
}

export const EVENT_STREAM_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache',
  Connection: 'keep-alive',
};
