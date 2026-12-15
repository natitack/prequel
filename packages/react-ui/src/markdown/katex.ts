// A reference, not an import, so the ambient declaration travels to every consumer.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- see above
/// <reference path="./katex-css.d.ts" />
/** KaTeX and its stylesheet as one chunk, which `Math.tsx` loads lazily. */
import 'katex/dist/katex.min.css';

export { default } from 'katex';
