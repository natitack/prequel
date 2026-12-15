import { Button, Card, CardAction, CardContent, CardHeader } from '@workers/react-ui';
import HeartPulse from 'lucide-react/dist/esm/icons/heart-pulse.mjs';

// CardAction is `ml-auto self-start`, so it right-aligns only as a direct child of a flex row.
// Under CardHeader, which wraps its children in a non-flex div, it stacks below the title, so
// each cell here wraps title and action in a flex row.

/** The canonical use: an action pinned opposite the card's title. */
export function Default() {
  return (
    <Card>
      <CardHeader icon={HeartPulse} iconColor="error">
        <div className="flex items-center gap-3">
          <h3 className="text-lg font-semibold text-neutral-12">Resting heart rate</h3>
          <CardAction>
            <Button variant="ghost" color="neutral" size="sm">
              View trend
            </Button>
          </CardAction>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-bold tabular-nums text-neutral-12">54</span>
          <span className="text-sm text-neutral-11">bpm</span>
        </div>
      </CardContent>
    </Card>
  );
}

/** It holds any trailing control — here a pair of buttons. */
export function MultipleActions() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <h3 className="text-lg font-semibold text-neutral-12">Weekly report</h3>
          <CardAction>
            <div className="flex items-center gap-2">
              <Button variant="ghost" color="neutral" size="sm">
                CSV
              </Button>
              <Button variant="outline" color="accent" size="sm">
                PDF
              </Button>
            </div>
          </CardAction>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-neutral-11">Five sessions, 48.2 km total.</p>
      </CardContent>
    </Card>
  );
}
