/** Helpers that keep gateway-token signing in one place for service binding calls. */

import type { ServiceAuthEnv, UserContext } from '../types/auth.js';
import { signGatewayRequest } from './internal-auth.js';
import { identitySignatureFor } from './identity-signing.js';
import { ServiceBindingError, type TracedErrorResponse } from './error-handling.js';
import { hc } from 'hono/client';
import type { Hono } from 'hono';

export interface CallServiceBindingOptions<T> {
  fetcher: Fetcher;
  url: string;
  env: ServiceAuthEnv;
  userContext?: UserContext;
  schema: { parse: (data: unknown) => T };
  method?: string;
  body?: string;
  targetWorker?: string;
}

/** Calls a service binding with gateway-token signing and a Zod-validated response. */
export async function callServiceBinding<T>(options: CallServiceBindingOptions<T>): Promise<T> {
  const {
    fetcher,
    url,
    env,
    userContext,
    schema,
    method = 'GET',
    body,
    targetWorker = 'unknown',
  } = options;
  const request = new Request(url, {
    method,
    body,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
  });

  const signedRequest = signGatewayRequest(
    request,
    env.GATEWAY_SECRET,
    env.WORKER_ID,
    userContext,
    await identitySignatureFor(env, request, env.WORKER_ID, userContext)
  );

  const response = await fetcher.fetch(signedRequest);

  if (response.ok) {
    const data = await response.json();
    return schema.parse(data);
  }

  const errorText = await response.text();
  let errorData: TracedErrorResponse;

  try {
    errorData = JSON.parse(errorText);
  } catch {
    // If response isn't JSON, wrap it in a TracedErrorResponse
    errorData = { error: errorText };
  }

  throw new ServiceBindingError(
    `${targetWorker} request failed (${response.status}): ${errorData.error || errorText}`,
    response.status,
    errorData,
    targetWorker
  );
}

export interface CreateAuthenticatedRpcClientOptions<_TApp = unknown> {
  baseUrl: string;
  env: ServiceAuthEnv;
  userContext?: UserContext;
  fetcher: Fetcher;
}

/** A Hono RPC client that signs each request, so calls read like local ones. */
export function createAuthenticatedRpcClient<TApp extends Hono<any, any, any>>(
  options: CreateAuthenticatedRpcClientOptions<TApp>
): ReturnType<typeof hc<TApp>> {
  const { baseUrl, env, userContext, fetcher } = options;

  return hc<TApp>(baseUrl, {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const signedRequest = signGatewayRequest(
        request,
        env.GATEWAY_SECRET,
        env.WORKER_ID,
        userContext
      );
      return fetcher.fetch(signedRequest);
    },
  });
}
