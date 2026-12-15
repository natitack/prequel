import { Badge, CodeBlock, DisclosureCard } from '@workers/react-ui';
import Brain from 'lucide-react/dist/esm/icons/brain.mjs';
import ListChecks from 'lucide-react/dist/esm/icons/list-checks.mjs';
import SquareTerminal from 'lucide-react/dist/esm/icons/square-terminal.mjs';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
  audit: {
    ceiling:
      'A DisclosureCard trigger is two lines by design — its label over a one-line ' +
      'preview of what opening shows — and LongLabel wraps on purpose. It is a ' +
      'card face, not a record row of a summary list.',
  },
};

const CODE =
  "const res = await fetch('https://example.com/forecast');\nconsole.log(await res.json());";

/** Closed, as it is by default: the label, and one line of what opening shows. */
export function Default() {
  return (
    <DisclosureCard
      label="Reasoning"
      icon={Brain}
      preview="The user wants the forecast for the weekend, so first find the city."
      className="w-full max-w-xl"
    >
      <p className="pb-3 text-sm text-neutral-11">
        The whole of the reasoning, in the tone of detail.
      </p>
    </DisclosureCard>
  );
}

/** Open: the preview gives way to the content. */
export function Open() {
  return (
    <DisclosureCard
      label="Fetched a page"
      icon={SquareTerminal}
      preview={CODE.split('\n')[0]}
      previewMono
      defaultOpen
      className="w-full max-w-xl"
    >
      <div className="pb-3">
        <CodeBlock code={CODE} language="JavaScript" wrap />
      </div>
    </DisclosureCard>
  );
}

/** A badge carries the state, and is part of the trigger's name. */
export function WithBadge() {
  return (
    <DisclosureCard
      label="Ran JavaScript 3 times"
      icon={SquareTerminal}
      badge={
        <Badge variant="solid" color="warning" size="sm">
          1 error output
        </Badge>
      }
      preview={CODE.split('\n')[0]}
      previewMono
      className="w-full max-w-xl"
    >
      <p className="pb-3 text-sm text-neutral-11">Three runs.</p>
    </DisclosureCard>
  );
}

/** Cards inside a card: the inner ones are `nested`, so they draw no box of their own. */
export function Nested() {
  return (
    <DisclosureCard
      label="6 steps · 3 tool runs, 3 reasoning"
      icon={ListChecks}
      preview="Ran JavaScript"
      defaultOpen
      className="w-full max-w-xl"
    >
      <ul className="mb-2 divide-y divide-border-structural border-t border-border-structural ps-3 sm:ps-6">
        <li>
          <DisclosureCard label="Reasoning" icon={Brain} preview="Find the city first." nested>
            <p className="pb-3 text-sm text-neutral-11">Find the city first.</p>
          </DisclosureCard>
        </li>
        <li>
          <DisclosureCard
            label="Fetched a page"
            icon={SquareTerminal}
            preview={CODE.split('\n')[0]}
            previewMono
            nested
          >
            <div className="pb-3">
              <CodeBlock code={CODE} language="JavaScript" wrap />
            </div>
          </DisclosureCard>
        </li>
      </ul>
    </DisclosureCard>
  );
}

/** A long label wraps under itself; the preview still clips to one line. */
export function LongLabel() {
  return (
    <DisclosureCard
      label="Searched the web for the opening hours of every library branch in the county, 14 runs"
      icon={SquareTerminal}
      badge={<Badge size="sm">No output yet</Badge>}
      preview="await search('library opening hours site:county.gov and every branch listed on the page')"
      previewMono
      className="w-full max-w-sm"
    >
      <p className="pb-3 text-sm text-neutral-11">Fourteen runs.</p>
    </DisclosureCard>
  );
}
