import { Textarea } from '@workers/react-ui';

// Like Input, the size prop is `scale`; `autoResize` grows the field instead of scrolling.

/** The canonical use: a labelled multi-line field. */
export function Default() {
  return (
    <div className="max-w-md">
      <label htmlFor="textarea-notes" className="mb-1 block text-xs font-medium text-neutral-11">
        Session notes
      </label>
      <Textarea
        id="textarea-notes"
        rows={4}
        defaultValue="Legs felt heavy for the first 3 km, then settled. Held 4:31 /km for the intervals without drifting."
      />
    </div>
  );
}

/** The primary variant axis: three scales. */
export function Scales() {
  return (
    <div className="flex max-w-md flex-col gap-3">
      <Textarea scale="sm" rows={2} defaultValue="Small" />
      <Textarea scale="md" rows={2} defaultValue="Medium" />
      <Textarea scale="lg" rows={2} defaultValue="Large" />
    </div>
  );
}

/** `autoResize` sizes to content — shown here holding a longer note without a scrollbar. */
export function AutoResize() {
  return (
    <div className="max-w-md">
      <Textarea
        autoResize
        defaultValue={
          'Auto-resizing: this field grows with its content rather than scrolling.\n\n' +
          'Useful for report notes, where the length is unpredictable and a fixed\n' +
          'height either wastes space or hides text.'
        }
      />
    </div>
  );
}

/** States: placeholder, invalid (driven by aria-invalid), and disabled. */
export function States() {
  return (
    <div className="flex max-w-md flex-col gap-3">
      <Textarea rows={2} placeholder="Add a note…" />
      <Textarea rows={2} defaultValue="Too short" aria-invalid />
      <Textarea rows={2} defaultValue="Locked while the report generates" disabled />
    </div>
  );
}
