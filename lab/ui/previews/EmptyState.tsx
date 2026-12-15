import Dumbbell from 'lucide-react/dist/esm/icons/dumbbell.mjs';
import { Button, Card, CardContent, EmptyState } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

/** A title alone: inside a card, the heading above already says what is missing. */
export function Default() {
  return (
    <Card className="w-full max-w-md">
      <CardContent>
        <EmptyState title="No sessions in this range" />
      </CardContent>
    </Card>
  );
}

/** With a description that names what the user can do about it. */
export function WithDescription() {
  return <EmptyState title="No errors" description="Nothing has failed in the last 24 hours." />;
}

/** `outline` frames a page-level state: an icon, and the action that fills it. */
export function Outline() {
  return (
    <div className="w-full max-w-md">
      <EmptyState
        variant="outline"
        icon={Dumbbell}
        title="No workouts yet"
        description="Log one and it shows up here."
        action={<Button size="sm">Log a workout</Button>}
      />
    </div>
  );
}
