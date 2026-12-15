/**
 * Test-only ambient types for the wide (lint/editor) tsconfig.
 *
 * This file lives under test/, which only tsconfig.json includes — it never
 * enters the emit graph (tsconfig.build.json includes src/** only), so nothing
 * here can change what ships.
 *
 * `onmessage`: @types/node enters the wide graph through vitest/vite. Every
 * fetch/crypto global it declares (web-globals/*.d.ts: Request, Response,
 * Headers, crypto, …) is guarded by `typeof globalThis extends { onmessage: any }`
 * — its marker for "a DOM-like environment already owns these globals". Without
 * the marker, Node's undici/webcrypto declarations win the merge: `new Request()`
 * stops matching @cloudflare/workers-types' signatures and
 * `crypto.subtle.timingSafeEqual` disappears — which is exactly what this
 * package's source and bench files type against. Declaring the marker makes
 * every one of those guards defer to the workers-types globals instead.
 */
declare global {
  // eslint-disable-next-line no-var -- ambient globals must be `var` to appear on `typeof globalThis`
  var onmessage: unknown;
}

export {};
