/**
 * The stylesheet `katex.ts` imports for its side effect. Neither this package
 * nor every consumer that type-checks its source has `vite/client` types, so
 * TypeScript needs telling that the module exists. `katex.ts` references this
 * file, which is what carries it into those consumers' programs.
 */
declare module 'katex/dist/katex.min.css';
