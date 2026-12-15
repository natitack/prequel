import { DisclosureRow } from '@workers/react-ui';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

/** One line until asked for: its name, what it comes to, and a chevron. */
export function Default() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      <DisclosureRow title="Usage" summary="34% context · $0.0231">
        <p className="text-sm text-neutral-11">Tokens in, tokens out, what was read from cache.</p>
      </DisclosureRow>
      <DisclosureRow title="Tools" summary="All 14 on">
        <p className="text-sm text-neutral-11">Every tool, each with its switch.</p>
      </DisclosureRow>
    </div>
  );
}

/** A summary that needs attention says so in its tone as well as its words. */
export function Warning() {
  return (
    <div className="w-full max-w-sm">
      <DisclosureRow title="Usage" summary="85% context, nearly full" tone="warning">
        <p className="text-sm text-neutral-11">Tokens in, tokens out, what was read from cache.</p>
      </DisclosureRow>
    </div>
  );
}

/** Open from the start, for a screen with nothing else to show. */
export function Open() {
  return (
    <div className="w-full max-w-sm">
      <DisclosureRow title="Tools" summary="All 14 on" defaultOpen>
        <p className="text-sm text-neutral-11">Every tool, each with its switch.</p>
      </DisclosureRow>
    </div>
  );
}
