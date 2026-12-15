/**
 * Zod's `new Function('')` feature probe is blocked by the CSP and raises a violation on every
 * load; `jitless` skips it. main.tsx imports this before any schema, since Zod reads the flag as
 * each schema is built.
 */
import { config } from 'zod';

config({ jitless: true });
