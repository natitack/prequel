import type {
  DebugAuthEnv,
  DebugAuthVariables,
  LoggingVariables,
  ServiceAuthEnv,
  ServiceAuthVariables,
  TracingVariables,
} from '@workers/shared';

/** `NOTES_DB` is the only binding: the user arrives opaque, on the gateway's `X-User-Context`. */
export interface Env extends ServiceAuthEnv, DebugAuthEnv {
  NOTES_DB: D1Database;
  WORKER_ID: string;
  ENVIRONMENT: string;
}

export interface NotesVariables {
  /** Set by `requireUser`, so every handler after it reads a non-empty id. */
  userId: string;
}

export type AppVariables = ServiceAuthVariables &
  TracingVariables &
  LoggingVariables &
  DebugAuthVariables &
  NotesVariables;
