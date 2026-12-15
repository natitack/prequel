/**
 * Feature-flag middleware: `flagsMiddleware` attaches a reader; `flagGate` skips a subtree.
 */

import type { Context, MiddlewareHandler } from 'hono';
import { createFlagReader, type FlagEnv, type FlagReader } from './reader.js';
import type { FlagDefinition, FlagKey } from './registry.js';

export interface FlagsMiddlewareOptions<E extends FlagEnv> {
  registry?: readonly FlagDefinition[];
  getKv?: (env: E) => KVNamespace | undefined;
  cacheTtlMs?: number;
}

export function flagsMiddleware<E extends FlagEnv>(
  opts: FlagsMiddlewareOptions<E> = {}
): MiddlewareHandler<{ Bindings: E; Variables: { flags: FlagReader } }> {
  return async (c, next) => {
    c.set(
      'flags',
      createFlagReader<E>({
        env: c.env,
        registry: opts.registry,
        getKv: opts.getKv,
        cacheTtlMs: opts.cacheTtlMs,
      })
    );
    return next();
  };
}

export interface FlagGateOptions<E extends FlagEnv> {
  flag: FlagKey;
  getReader?: (c: Context<{ Bindings: E }>) => FlagReader | undefined;
  respond: (c: Context<{ Bindings: E }>) => Response | Promise<Response>;
  getKv?: (env: E) => KVNamespace | undefined;
}

/** Passes requests through while the flag is ON; otherwise responds with `respond(c)`. */
export function flagGate<E extends FlagEnv>(
  opts: FlagGateOptions<E>
): MiddlewareHandler<{ Bindings: E; Variables: { flags?: FlagReader } }> {
  return async (c, next) => {
    // Narrow the context here: Hono's `Context` is invariant on its env type.
    const cc = c as unknown as Context<{ Bindings: E }>;
    const reader =
      opts.getReader?.(cc) ??
      (c.get('flags') as FlagReader | undefined) ??
      createFlagReader<E>({ env: c.env, getKv: opts.getKv });
    if (await reader.isEnabled(opts.flag)) {
      return next();
    }
    return opts.respond(cc);
  };
}
