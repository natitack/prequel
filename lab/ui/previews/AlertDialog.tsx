import { AlertDialog } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 700,
};

// Compound confirmation modal. `tone` and the action's `color` are separate: a destructive
// confirmation sets both, since `Action` defaults to the accent colour.
const noop = () => {};

/** The canonical use: a destructive confirmation. */
export function Default() {
  return (
    <AlertDialog open onOpenChange={noop} tone="danger">
      <AlertDialog.Title>Delete this activity?</AlertDialog.Title>
      <AlertDialog.Description>
        The session and its heart-rate trace are removed permanently. This cannot be undone.
      </AlertDialog.Description>
      <AlertDialog.Actions>
        <AlertDialog.Cancel>Keep it</AlertDialog.Cancel>
        <AlertDialog.Action color="danger">Delete activity</AlertDialog.Action>
      </AlertDialog.Actions>
    </AlertDialog>
  );
}

/** The default tone, for a non-destructive confirmation. */
export function DefaultTone() {
  return (
    <AlertDialog open onOpenChange={noop}>
      <AlertDialog.Title>Publish this page?</AlertDialog.Title>
      <AlertDialog.Description>
        It becomes visible to everyone with the link straight away.
      </AlertDialog.Description>
      <AlertDialog.Actions>
        <AlertDialog.Cancel>Not yet</AlertDialog.Cancel>
        <AlertDialog.Action>Publish</AlertDialog.Action>
      </AlertDialog.Actions>
    </AlertDialog>
  );
}

/** Title and actions only — for a confirmation that needs no elaboration. */
export function TitleOnly() {
  return (
    <AlertDialog open onOpenChange={noop} tone="danger">
      <AlertDialog.Title>Discard unsaved changes?</AlertDialog.Title>
      <AlertDialog.Actions>
        <AlertDialog.Cancel>Back to editing</AlertDialog.Cancel>
        <AlertDialog.Action color="danger">Discard</AlertDialog.Action>
      </AlertDialog.Actions>
    </AlertDialog>
  );
}
