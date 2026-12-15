import { useState } from 'react';
import { Alert, Button } from '@workers/react-ui';

// `icon` is a boolean: the component picks the glyph from `variant`.

/** The canonical use: an inline notice in page flow. */
export function Default() {
  return (
    <div className="max-w-lg">
      <Alert variant="info">
        Your data is synced through 07:12 today. Newer activities appear within a few minutes.
      </Alert>
    </div>
  );
}

/** The primary variant axis — all four semantic tones (info / warning / error / draft). */
export function Variants() {
  return (
    <div className="flex max-w-lg flex-col gap-3">
      <Alert variant="info">Reports are generated overnight and cached for 24 hours.</Alert>
      <Alert variant="draft">Coaching report not yet saved — 14 activities analysed.</Alert>
      <Alert variant="warning">
        Three activities are missing heart-rate data, so zone analysis is approximate.
      </Alert>
      <Alert variant="error">
        Could not reach the activity provider. Retrying automatically in 5 minutes.
      </Alert>
    </div>
  );
}

/** `icon` toggles the variant's leading glyph. */
export function WithAndWithoutIcon() {
  return (
    <div className="flex max-w-lg flex-col gap-3">
      <Alert variant="warning" icon>
        With icon — the glyph is chosen by the variant.
      </Alert>
      <Alert variant="warning" icon={false}>
        Without icon — text only, for dense layouts.
      </Alert>
    </div>
  );
}

/** Alerts hold rich children, not just a string. */
export function RichContent() {
  return (
    <div className="max-w-lg">
      <Alert variant="error">
        <p className="font-semibold">Export failed</p>
        <p className="mt-1 text-sm">
          The PDF renderer timed out after 30 s. Try exporting a shorter date range, or download the
          raw data as CSV instead.
        </p>
      </Alert>
    </div>
  );
}

/**
 * `onDismiss` adds a close button; `role="status"` keeps a notice present on load from
 * interrupting.
 */
export function Dismissible() {
  const [shown, setShown] = useState(true);
  return (
    <div className="max-w-lg">
      {shown ? (
        <Alert variant="warning" role="status" onDismiss={() => setShown(false)}>
          1.20 of 10.00 credits left today.
        </Alert>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setShown(true)}>
          Show it again
        </Button>
      )}
    </div>
  );
}
