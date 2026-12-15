/**
 * @workers/client-runtime: shared stateful browser runtime for SPA clients. Source-first, consumed
 * directly by Vite apps. Presentational pieces live in @workers/react-ui.
 */
export {
  createAppAuthClient,
  useRerunGuards,
  type AppAuthClient,
  type GuardedRouter,
} from './auth/index.js';
export {
  useConfig,
  useFlags,
  useFlag,
  resetAppConfigCache,
  type AppConfig,
  type UseConfigResult,
} from './config/index.js';
