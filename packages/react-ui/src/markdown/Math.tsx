// The KaTeX island, the one file in `src/markdown/` that injects HTML.
// `trust: false` is what makes that safe: `trust: true` would let TeX emit links and styles.
// KaTeX loads on the first formula, so raw TeX shows until it arrives or if it fails.
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type katex from 'katex';

type Katex = typeof katex;

let loading: Promise<Katex> | null = null;
let loaded: Katex | null = null;

/** One import for the page. A failed one is forgotten, so the next formula retries. */
function loadKatex(): Promise<Katex> {
  loading ??= import('./katex').then(
    (module) => (loaded = module.default),
    (error: unknown) => {
      loading = null;
      throw error;
    }
  );
  return loading;
}

function toHtml(renderer: Katex, tex: string, displayMode: boolean): string | null {
  try {
    return renderer.renderToString(tex, {
      displayMode,
      throwOnError: false,
      trust: false,
      strict: 'ignore',
    });
  } catch {
    return null;
  }
}

export interface MathFormulaProps {
  tex: string;
  display: boolean;
}

export function MathFormula({ tex, display }: MathFormulaProps): ReactElement {
  const [renderer, setRenderer] = useState<Katex | null>(loaded);

  useEffect(() => {
    if (renderer) return;
    let live = true;
    loadKatex().then(
      (ready) => {
        if (live) setRenderer(ready);
      },
      () => {}
    );
    return () => {
      live = false;
    };
  }, [renderer]);

  // Memoized because a streaming reply re-renders every formula on every chunk.
  const html = useMemo(
    () => (renderer ? toHtml(renderer, tex, display) : null),
    [renderer, tex, display]
  );

  if (html === null) {
    return (
      <code className="rounded-control bg-surface-control px-1 py-0.5 text-[0.85em]">{tex}</code>
    );
  }
  return (
    <span
      className={display ? undefined : INLINE_CLASS}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

// KaTeX sizes each run to its content on one line, so a run wider than the line, as pasted
// `$HOME/bin:$PATH` reads, passes it. Sized to the line, it wraps; `!` beats KaTeX's unlayered CSS.
const INLINE_CLASS = '[&_.katex-base]:w-auto! [&_.katex-base]:whitespace-normal!';
