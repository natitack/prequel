import { Card, CardContent, CardHeader } from '@workers/react-ui';
import Activity from 'lucide-react/dist/esm/icons/activity.mjs';

// The unstyled body slot: it adds no padding, since the Card's `size` owns that.

/** The canonical use: body copy under a header. */
export function Default() {
  return (
    <Card>
      <CardHeader icon={Activity}>
        <h3 className="text-lg font-semibold text-neutral-12">Morning run</h3>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-neutral-11">
          8.2 km along the river path, finishing just after sunrise. Average pace 5:12 / km.
        </p>
      </CardContent>
    </Card>
  );
}

/** Content-only cards are common for tiles and list rows. */
export function ContentOnly() {
  return (
    <Card>
      <CardContent>
        <p className="text-sm text-neutral-12">
          A card needs no header — content alone is a valid composition.
        </p>
      </CardContent>
    </Card>
  );
}

/** It holds arbitrary children, including a stat block. */
export function StatBlock() {
  return (
    <Card>
      <CardContent>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-bold tabular-nums text-neutral-12">48.2</span>
          <span className="text-sm text-neutral-11">km this week</span>
        </div>
        <p className="mt-2 text-xs text-neutral-11">Up 12.8 km on last week.</p>
      </CardContent>
    </Card>
  );
}
