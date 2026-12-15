/**
 * Feature-flag service — a formalized, KV-backed, fail-open flag system that
 * generalizes the maintenance kill-switch to N named flags. See registry.ts.
 */
export { type FlagReader } from './reader.js';
export { flagsMiddleware } from './middleware.js';
