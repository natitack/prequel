import { Card, CardContent, LoadingState } from '@workers/react-ui';

/** A status region: the spinner, and the word a screen reader announces. */
export function Default() {
  return <LoadingState />;
}

/** Its own label, when "loading" says less than what is happening. */
export function Labelled() {
  return <LoadingState label="Syncing sessions…" />;
}

/** Inside a card it holds the height the content will take. */
export function InACard() {
  return (
    <Card className="w-full max-w-md">
      <CardContent>
        <LoadingState />
      </CardContent>
    </Card>
  );
}
