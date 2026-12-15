import { Input } from '@workers/react-ui';

// The size prop is `scale`, not `size`: `InputProps` omits the native attribute and re-adds it.

/** The canonical use: a labelled text field. */
export function Default() {
  return (
    <div className="max-w-sm">
      <label htmlFor="input-email" className="mb-1 block text-xs font-medium text-neutral-11">
        Work email
      </label>
      <Input id="input-email" type="email" placeholder="you@example.com" />
    </div>
  );
}

/** The primary variant axis: three scales sharing the DS's density tokens. */
export function Scales() {
  return (
    <div className="flex max-w-sm flex-col gap-3">
      <Input scale="sm" placeholder="Small" defaultValue="Small" />
      <Input scale="md" placeholder="Medium" defaultValue="Medium" />
      <Input scale="lg" placeholder="Large" defaultValue="Large" />
    </div>
  );
}

/** States. `aria-invalid` is what drives the error styling — there is no `invalid` prop. */
export function States() {
  return (
    <div className="flex max-w-sm flex-col gap-4">
      <div>
        <label htmlFor="input-filled" className="mb-1 block text-xs font-medium text-neutral-11">
          Filled
        </label>
        <Input id="input-filled" defaultValue="Field Research" />
      </div>
      <div>
        <label htmlFor="input-invalid" className="mb-1 block text-xs font-medium text-neutral-11">
          Invalid
        </label>
        <Input id="input-invalid" defaultValue="not-an-email" aria-invalid />
        <p className="mt-1 text-xs text-destructive-11">Enter a valid email address.</p>
      </div>
      <div>
        <label htmlFor="input-disabled" className="mb-1 block text-xs font-medium text-neutral-11">
          Disabled
        </label>
        <Input id="input-disabled" defaultValue="Locked by admin" disabled />
      </div>
    </div>
  );
}

/** Input types pass straight through to the native element. */
export function Types() {
  return (
    <div className="flex max-w-sm flex-col gap-3">
      <Input type="search" placeholder="Search activities" />
      <Input type="number" defaultValue="12.4" />
      <Input type="date" defaultValue="2026-07-30" />
      <Input type="password" defaultValue="correct-horse" />
    </div>
  );
}
