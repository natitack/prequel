import { Button, Dialog, Input } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 700,
};

// Portals out, so the overlay fills the capture viewport: `meta` pins layout:'single'.
// `open` is static and `onOpenChange` a no-op: these cards are screenshots of the open state.
const noop = () => {};

/** The canonical composition: header, body, footer with the confirming action last. */
export function Default() {
  return (
    <Dialog open onOpenChange={noop}>
      <Dialog.Header>Rename workspace</Dialog.Header>
      <Dialog.Body>
        <label
          htmlFor="dialog-workspace-name"
          className="mb-1 block text-xs font-medium text-neutral-11"
        >
          Workspace name
        </label>
        <Input id="dialog-workspace-name" defaultValue="Field Research" />
      </Dialog.Body>
      <Dialog.Footer>
        <Button variant="outline" color="neutral">
          Cancel
        </Button>
        <Button variant="solid" color="accent">
          Rename
        </Button>
      </Dialog.Footer>
    </Dialog>
  );
}

/** Description sits under the title, for dialogs that need a sentence of context. */
export function WithDescription() {
  return (
    <Dialog open onOpenChange={noop} maxWidth="sm">
      <Dialog.Header>Publish this page?</Dialog.Header>
      {/*
        Dialog.Description has no padding, so it goes inside Dialog.Body to get the
        panel's inset.
      */}
      <Dialog.Body>
        <Dialog.Description>
          It becomes visible to everyone with the link straight away.
        </Dialog.Description>
        <p className="mt-2 text-sm text-neutral-11">
          You can unpublish at any time from the page’s settings menu.
        </p>
      </Dialog.Body>
      <Dialog.Footer>
        <Button variant="outline" color="neutral">
          Not yet
        </Button>
        <Button variant="solid" color="accent">
          Publish
        </Button>
      </Dialog.Footer>
    </Dialog>
  );
}

/** maxWidth widens the panel — `2xl` suits side-by-side form layouts. */
export function WideForm() {
  return (
    <Dialog open onOpenChange={noop} maxWidth="2xl">
      <Dialog.Header>New activity</Dialog.Header>
      <Dialog.Body>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="dialog-activity"
              className="mb-1 block text-xs font-medium text-neutral-11"
            >
              Activity
            </label>
            <Input id="dialog-activity" defaultValue="Trail run" />
          </div>
          <div>
            <label
              htmlFor="dialog-distance"
              className="mb-1 block text-xs font-medium text-neutral-11"
            >
              Distance (km)
            </label>
            <Input id="dialog-distance" defaultValue="12.4" />
          </div>
        </div>
      </Dialog.Body>
      <Dialog.Footer>
        <Button variant="outline" color="neutral">
          Cancel
        </Button>
        <Button variant="solid" color="accent">
          Save activity
        </Button>
      </Dialog.Footer>
    </Dialog>
  );
}
