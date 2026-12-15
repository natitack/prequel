import { Button, Card, CardContent, CardFooter, CardHeader } from '@workers/react-ui';
import Activity from 'lucide-react/dist/esm/icons/activity.mjs';

// CardFooter draws its own top border and spacing (`mt-4 pt-4 border-t`), so it
// must be the last child of a Card to read correctly.

/** The canonical use: metadata under a rule at the foot of the card. */
export function Default() {
  return (
    <Card>
      <CardHeader icon={Activity}>
        <h3 className="text-lg font-semibold text-neutral-12">Morning run</h3>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-neutral-11">8.2 km at 5:12 /km.</p>
      </CardContent>
      <CardFooter>
        <span className="text-xs text-neutral-10">Recorded 6:04 AM · Synced</span>
      </CardFooter>
    </Card>
  );
}

/** Footers commonly carry the card's actions, right-aligned. */
export function WithActions() {
  return (
    <Card>
      <CardHeader>
        <h3 className="text-lg font-semibold text-neutral-12">Delete this activity?</h3>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-neutral-11">This cannot be undone.</p>
      </CardContent>
      <CardFooter>
        <div className="flex items-center justify-end gap-3">
          <Button variant="outline" color="neutral" size="sm">
            Cancel
          </Button>
          <Button variant="solid" color="danger" size="sm">
            Delete
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}

/** A split footer: status on the left, action on the right. */
export function SplitRow() {
  return (
    <Card>
      <CardContent>
        <p className="text-sm text-neutral-12">Coaching report for week 30.</p>
      </CardContent>
      <CardFooter>
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-neutral-10">Generated 04:12</span>
          <Button variant="ghost" color="accent" size="sm">
            Download PDF
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}
