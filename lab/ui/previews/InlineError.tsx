import { Button, InlineError, Input } from '@workers/react-ui';

/** A form-level failure the user resolves in place, under the field it is about. */
export function Default() {
  return (
    <div className="flex w-full max-w-xs flex-col gap-2">
      <Input aria-label="Category name" defaultValue="Legs" />
      <InlineError error={new Error('A category named Legs already exists.')} />
      <Button size="sm" className="self-start">
        Save
      </Button>
    </div>
  );
}

/** An error with no message of its own falls back to a plain sentence. */
export function Fallback() {
  return <InlineError error={{ code: 409 }} fallback="Could not save the category." />;
}
