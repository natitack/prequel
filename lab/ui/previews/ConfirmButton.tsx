import { Button, ConfirmButton } from '@workers/react-ui';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2.mjs';

// `children` is a slot, not a label: a single React element that ConfirmButton clones to attach
// open-on-click, such as a <Button>. A bare string child renders an unstyled wrapper.
// `confirmColor='danger'` also sets the dialog's tone. The confirm step needs a click, so
// the static cards show the trigger and `loading`.
const noop = () => {};

/** The canonical use: a destructive action gated behind a confirmation dialog. */
export function Default() {
  return (
    <ConfirmButton onConfirm={noop} confirmLabel="Delete" confirmColor="danger">
      <Button variant="solid" color="danger" leftIcon={Trash2}>
        Delete activity
      </Button>
    </ConfirmButton>
  );
}

/** `confirmColor` sets the intent of the confirming action inside the dialog. */
export function ConfirmColors() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ConfirmButton onConfirm={noop} confirmLabel="Delete" confirmColor="danger">
        <Button variant="solid" color="danger">
          Danger
        </Button>
      </ConfirmButton>
      <ConfirmButton onConfirm={noop} confirmLabel="Archive" confirmColor="warning">
        <Button variant="solid" color="warning">
          Warning
        </Button>
      </ConfirmButton>
      <ConfirmButton onConfirm={noop} confirmLabel="Publish" confirmColor="accent">
        <Button variant="solid" color="accent">
          Accent
        </Button>
      </ConfirmButton>
    </div>
  );
}

/** Any element works as the trigger — here a quieter outline and a ghost button. */
export function TriggerVariants() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ConfirmButton onConfirm={noop} confirmLabel="Remove" confirmColor="danger">
        <Button variant="outline" color="danger" leftIcon={Trash2}>
          Remove
        </Button>
      </ConfirmButton>
      <ConfirmButton onConfirm={noop} confirmLabel="Reset" confirmColor="neutral">
        <Button variant="ghost" color="neutral">
          Reset to defaults
        </Button>
      </ConfirmButton>
    </div>
  );
}

/** `title` / `description` supply the dialog's copy. */
export function WithDialogCopy() {
  return (
    <ConfirmButton
      onConfirm={noop}
      confirmLabel="Delete report"
      cancelLabel="Keep it"
      confirmColor="danger"
      title="Delete this coaching report?"
      description="The generated PDF and its charts are removed. The underlying activities are untouched."
    >
      <Button variant="solid" color="danger">
        Delete report
      </Button>
    </ConfirmButton>
  );
}

/** `loading` is statically renderable — the in-flight state, next to an idle one. */
export function Loading() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ConfirmButton onConfirm={noop} confirmLabel="Delete" confirmColor="danger" loading>
        <Button variant="solid" color="danger" loading loadingText="Deleting…">
          Delete
        </Button>
      </ConfirmButton>
      <ConfirmButton onConfirm={noop} confirmLabel="Delete" confirmColor="danger">
        <Button variant="solid" color="danger">
          Idle, for comparison
        </Button>
      </ConfirmButton>
    </div>
  );
}
