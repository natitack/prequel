import type { ReactNode } from 'react';
import Folder from 'lucide-react/dist/esm/icons/folder.mjs';
import { PaneHeader, PaneToggle } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
};

// The header row every pane and page shares: one min-height, safe-area rule and title shape.
// Drawers, sidebars and product page headers all draw it, which stops them drifting.
const noop = () => {};

function Pane({ children }: { children: ReactNode }) {
  return (
    <div className="w-full overflow-hidden rounded-surface border border-border-structural">
      {children}
      <p className="p-4 text-sm text-neutral-11">The body below it is what scrolls.</p>
    </div>
  );
}

function Hide({ label, side }: { label: string; side: 'start' | 'end' }) {
  return <PaneToggle side={side} expanded paneLabel={label} onExpandedChange={noop} />;
}

/** The canonical use: a pane's name, and the gutter a word needs at both ends. */
export function Default() {
  return (
    <Pane>
      <PaneHeader title="Conversation details" />
    </Pane>
  );
}

/** `leading` and `trailing` hold the pane's controls; the trailing gutter halves for them. */
export function WithControls() {
  return (
    <Pane>
      <PaneHeader
        title="Conversation details"
        leading={<Hide label="Conversations" side="start" />}
        trailing={<Hide label="Details" side="end" />}
      />
    </Pane>
  );
}

const LONG_TITLE = 'Comparing every kitchen layout we looked at, with what each one costs';

function Place({ name }: { name: string }) {
  return (
    <a
      href="#workspace"
      onClick={(event) => event.preventDefault()}
      className="relative -my-3.5 inline-flex min-h-11 max-w-full min-w-0 items-center gap-1 self-center rounded-control text-xs text-neutral-11 hover:text-neutral-12 md:-my-1 md:min-h-6 lg:self-start"
    >
      <Folder aria-hidden className="size-3 shrink-0" />
      <span className="min-w-0 truncate">{name}</span>
    </a>
  );
}

/** `subtitle` is a line under the title, outside the heading: here, where the pane belongs. */
export function WithSubtitle() {
  return (
    <Pane>
      <PaneHeader
        title="Kitchen layout"
        titleClassName="text-center lg:text-start"
        subtitle={<Place name="Home reno" />}
        leading={<Hide label="Conversations" side="start" />}
        trailing={<Hide label="Details" side="end" />}
      />
    </Pane>
  );
}

/** A long title takes two lines and a long place truncates: each keeps its own line. */
export function LongTitleAndSubtitle() {
  return (
    <Pane>
      <PaneHeader
        title={LONG_TITLE}
        titleClassName="text-center lg:text-start"
        subtitle={<Place name="A workspace with a very long name that a phone cannot hold" />}
        leading={<Hide label="Conversations" side="start" />}
        trailing={<Hide label="Details" side="end" />}
      />
    </Pane>
  );
}

/** `loading`: the name has not arrived, so a skeleton stands in and no heading is announced. */
export function Loading() {
  return (
    <Pane>
      <PaneHeader
        loading
        title="Conversation details"
        trailing={<Hide label="Details" side="end" />}
      />
    </Pane>
  );
}

/** `hideTitle` keeps the name for a screen reader, drops the rule and closes the controls up. */
export function HiddenTitle() {
  return (
    <Pane>
      <PaneHeader
        title="Conversations"
        hideTitle
        divider={false}
        trailing={<Hide label="Conversations" side="start" />}
      />
    </Pane>
  );
}

/** A long, unbroken name wraps to a second line rather than pushing the control off a phone. */
export function LongTitle() {
  return (
    <Pane>
      <PaneHeader
        title="Averaging the pace of every long run since the marathon taper began"
        trailing={<Hide label="Details" side="end" />}
      />
    </Pane>
  );
}

/** `titleClassName` centres the heading, and the trailing spacer matches the control opposite. */
export function CentredTitle() {
  return (
    <Pane>
      <PaneHeader
        title="Averaging the pace of every long run"
        titleClassName="text-center"
        leading={<Hide label="Conversations" side="start" />}
        trailing={<span aria-hidden className="min-w-11 shrink-0 md:min-w-8" />}
      />
    </Pane>
  );
}
