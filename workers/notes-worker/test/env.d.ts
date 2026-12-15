// Types `exports` and `env` from 'cloudflare:workers' for the tests: workers-types declares both
// empty for each project to merge into. Derived from this worker's own `src/`, never hand-listed.
type NotesWorkerEnv = import('../src/env.js').Env;

declare namespace Cloudflare {
  interface Env extends NotesWorkerEnv {}
  interface GlobalProps {
    mainModule: typeof import('../src/index.js');
  }
}

// `import.meta.glob` is Vite's; test/setup.ts loads the migrations with it.
interface ImportMeta {
  glob<T = unknown>(
    pattern: string,
    options?: { query?: string; import?: string; eager?: boolean }
  ): Record<string, T>;
}
