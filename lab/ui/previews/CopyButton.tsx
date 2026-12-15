import { CopyButton } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
};

const REPLY = `Hydration is the water's weight over the flour's: **450 g** flour and **360 g** water is 80%.`;

/** The canonical use: a glyph that copies, and "Copied" before it once the copy lands. */
export function Default() {
  return <CopyButton text="pnpm --filter @lab/ui dev" label="Copy command" />;
}

/** Under a reply: a negative start margin lines the glyph up with the text above. */
export function UnderAReply() {
  return (
    <div className="flex max-w-prose flex-col gap-1">
      <p className="text-[0.9375rem] leading-relaxed text-neutral-12">{REPLY}</p>
      <CopyButton
        text={REPLY}
        label="Copy reply"
        statusPosition="after"
        className="-ms-3.5 self-start md:-ms-2"
      />
    </div>
  );
}

/** In a right-aligned bar the word sits before the glyph — `CodeBlock`'s header is this. */
export function InABar() {
  return (
    <div className="flex items-center rounded-surface border border-border-structural bg-surface-chrome py-1 pl-3 pr-1">
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-neutral-11">output.csv</span>
      <CopyButton text="date,distance_km\n2026-07-01,5.2" label="Copy output" />
    </div>
  );
}
