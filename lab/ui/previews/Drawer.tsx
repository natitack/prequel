import { ChevronDown } from 'lucide-react';
import { Button, Dialog, Drawer, Input } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 700,
};

// A modal side sheet with `BottomSheet`'s prop names: `isOpen` / `onClose`, and a string `title`.
// Fixed to a viewport edge and portals out, so `meta` pins layout:'single'.
const noop = () => {};

const CONVERSATIONS = [
  'Deload week plan',
  'Sleep and resting heart rate',
  'Marathon taper',
  'Why is my pace drifting?',
  'Protein per meal',
];

function ConversationList() {
  return (
    <div className="flex flex-col gap-1">
      {CONVERSATIONS.map((label) => (
        <Button key={label} variant="ghost" color="neutral" fullWidth className="justify-start">
          <span className="truncate">{label}</span>
        </Button>
      ))}
    </div>
  );
}

/** The canonical use: navigation that has no room to stay on screen. */
export function Default() {
  return (
    <Drawer isOpen onClose={noop} title="Conversations">
      <ConversationList />
    </Drawer>
  );
}

/** `side="end"` anchors it to the other edge — a detail or settings panel. */
export function EndSide() {
  return (
    <Drawer isOpen onClose={noop} title="Conversation settings" side="end" width="lg">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-neutral-11">Model</span>
          <span className="text-sm text-neutral-12">Automatic</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-neutral-11">Messages</span>
          <span className="text-sm tabular-nums text-neutral-12">42</span>
        </div>
        <Button variant="outline" color="danger" fullWidth>
          Delete conversation
        </Button>
      </div>
    </Drawer>
  );
}

/** `hideTitle` keeps the accessible name and drops the header rule. */
export function HiddenTitle() {
  return (
    <Drawer isOpen onClose={noop} title="Conversations" hideTitle width="sm">
      <ConversationList />
    </Drawer>
  );
}

/**
 * `header` stands where the title was, such as a control naming the place the list belongs to.
 * `title` stays the dialog's accessible name.
 */
export function WithHeader() {
  return (
    <Drawer
      isOpen
      onClose={noop}
      title="Threads"
      surface="chrome"
      header={
        <Button
          variant="ghost"
          color="neutral"
          fullWidth
          rightIcon={<ChevronDown className="h-4 w-4" aria-hidden />}
          className="justify-between"
        >
          <span className="truncate">Training block</span>
        </Button>
      }
    >
      <ConversationList />
    </Drawer>
  );
}

/** Long content scrolls inside the body; the header and close button stay put. */
export function Scrolling() {
  return (
    <Drawer isOpen onClose={noop} title="Conversations">
      <div className="flex flex-col gap-1">
        {Array.from({ length: 6 }, (_, group) => (
          <ConversationList key={group} />
        ))}
      </div>
    </Drawer>
  );
}

/**
 * A dialog opened from inside the drawer, such as a file's Rename, draws its own backdrop, so the
 * drawer dims under it with the page.
 */
export function WithDialog() {
  return (
    <Drawer isOpen onClose={noop} title="Details" side="end" width="lg">
      <ConversationList />
      <Dialog open onOpenChange={noop} maxWidth="sm">
        <Dialog.Header>Rename file</Dialog.Header>
        <Dialog.Body>
          <Input aria-label="Name" defaultValue="training-plan.md" />
        </Dialog.Body>
        <Dialog.Footer>
          <Button variant="outline" color="neutral" size="sm">
            Cancel
          </Button>
          <Button size="sm">Rename</Button>
        </Dialog.Footer>
      </Dialog>
    </Drawer>
  );
}

/**
 * `surface` picks the tone, and the close glyph follows `side` — so the control
 * always points at the edge the drawer is anchored to. Use the story bar to
 * compare: `chrome` is the sidebar's tone, `page` the default.
 */
export function Surfaces() {
  return (
    <div className="flex flex-col gap-3">
      <Drawer isOpen onClose={noop} title="Conversations" surface="chrome" width="sm">
        <ConversationList />
      </Drawer>
      <Drawer isOpen onClose={noop} title="Conversation settings" side="end" surface="page">
        <p className="text-sm text-neutral-11">
          Anchored to the other edge, so the glyph mirrors with it.
        </p>
      </Drawer>
    </div>
  );
}
