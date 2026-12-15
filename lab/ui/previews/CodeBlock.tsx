import { CodeBlock } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
};

const PYTHON = `import pandas as pd

runs = pd.read_csv("runs.csv", parse_dates=["started_at"])
weekly = runs.resample("W", on="started_at")["distance_km"].sum()
print(weekly.tail(4).round(1))`;

const LONG_LINE = `curl -sS https://api.example.com/v1/sessions?from=2026-07-02&to=2026-08-01&unit=metric&include=splits,heart_rate,elevation -H "Accept: application/json"`;

const OUTPUT = Array.from(
  { length: 24 },
  (_, i) => `2026-07-${String(i + 1).padStart(2, '0')}  ${(4 + ((i * 7) % 9)).toFixed(1)} km`
).join('\n');

/** The canonical use: a language label and a copy button over the code. */
export function Default() {
  return <CodeBlock language="python" code={PYTHON} />;
}

/** With no `language` the header holds only the copy button. */

export function Unlabelled() {
  return <CodeBlock code="pnpm --filter @lab/ui dev" />;
}

/** A long line scrolls inside the block; the page never widens. */
export function LongLine() {
  return <CodeBlock language="shell" code={LONG_LINE} />;
}

/** `wrap` folds the same line instead — for output, where columns do not matter. */
export function Wrapped() {
  return <CodeBlock language="shell" code={LONG_LINE} wrap />;
}

/** A `max-h-*` in `className` caps the block; the code scrolls beneath the header. */
export function Capped() {
  return <CodeBlock language="text" code={OUTPUT} className="max-h-64" />;
}
