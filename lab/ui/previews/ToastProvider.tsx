import { useEffect } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Dialog,
  ToastProvider,
  useToast,
} from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  minHeight: 700,
};

// Transient-notification root: a fixed viewport in a portal, publishing `useToast()`.
// `useToast()` outside a provider throws, rather than failing silently.
// Toasts exist only once `toast()` runs, so the stories fire on mount, with `timeout={0}`.

/** Fires a fixed list of toasts once, on mount. */
function ShowOnMount({
  toasts,
}: {
  toasts: {
    title: string;
    description?: string;
    variant?: 'accent' | 'warning' | 'error';
    id: string;
    action?: { label: string; onClick: () => void };
  }[];
}) {
  const { toast } = useToast();
  useEffect(() => {
    for (const t of toasts) toast(t);
  }, [toast, toasts]);
  return null;
}

// Module scope: a fresh array each render would re-run the effect, which calls `toast()` again.
// Each `id` is explicit, so re-firing one updates that toast instead of stacking a copy.
const SAVED = [
  {
    id: 'saved',
    title: 'Workout saved',
    description: '3 sets · 1,020 kg',
    variant: 'accent' as const,
  },
];

const ALL_THREE = [
  {
    id: 'v-accent',
    title: 'Export finished',
    description: '1,284 sets written to CSV.',
    variant: 'accent' as const,
  },
  {
    id: 'v-warning',
    title: 'Sync is behind',
    description: 'Last successful sync was 6 hours ago.',
    variant: 'warning' as const,
  },
  {
    id: 'v-error',
    title: 'Could not save',
    description: 'The set was not written. Check your connection.',
    variant: 'error' as const,
  },
];

const WITH_ACTION = [
  {
    id: 'archived',
    title: 'Conversation archived',
    variant: 'accent' as const,
    action: { label: 'Undo', onClick: () => undefined },
  },
];

const OVER_MODAL = [
  { id: 'over-modal', title: 'Saved while the dialog was open', variant: 'accent' as const },
];

/** The canonical wrap: provider at the root, anything that notifies inside it. */
export function Default() {
  return (
    <ToastProvider timeout={0}>
      <ShowOnMount toasts={SAVED} />
      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-neutral-12">Today</h3>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-neutral-11">
            The toast is portalled to a fixed viewport, so it is not laid out by this card.
          </p>
        </CardContent>
      </Card>
    </ToastProvider>
  );
}

/**
 * All three tones, with the default `limit` of 3. `title` is required, so no toast is icon-only.
 * There is no `success` tone: "this worked" is said with `accent`.
 */
export function Variants() {
  return (
    <ToastProvider timeout={0}>
      <ShowOnMount toasts={ALL_THREE} />
      <p className="text-sm text-neutral-11">Newest at the bottom.</p>
    </ToastProvider>
  );
}

/** `action` adds one text button under the message; choosing it runs the callback. */
export function WithAction() {
  return (
    <ToastProvider timeout={0}>
      <ShowOnMount toasts={WITH_ACTION} />
      <p className="text-sm text-neutral-11">Archiving is undone from the toast.</p>
    </ToastProvider>
  );
}

/**
 * `Z_TOAST` (55) sits above `Z_DIALOG` (50), so a toast fired under a modal is seen.
 * A modal hides the viewport from screen readers, so it may not be announced until it closes.
 */
export function OverAModal() {
  return (
    <ToastProvider timeout={0}>
      <ShowOnMount toasts={OVER_MODAL} />
      <Dialog open onOpenChange={() => undefined}>
        <Dialog.Header>Delete this workout?</Dialog.Header>
        <Dialog.Body>
          <p className="text-sm text-neutral-11">
            The toast sits above this surface rather than behind it.
          </p>
        </Dialog.Body>
        <Dialog.Footer>
          <Button variant="outline" size="sm">
            Cancel
          </Button>
          <Button color="danger" size="sm">
            Delete
          </Button>
        </Dialog.Footer>
      </Dialog>
    </ToastProvider>
  );
}
