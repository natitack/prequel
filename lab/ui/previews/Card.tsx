import {
  Badge,
  Button,
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
} from '@workers/react-ui';
// Deep per-icon imports — see the note in Button.tsx / lab/ui/README.md.
import Activity from 'lucide-react/dist/esm/icons/activity.mjs';
import HeartPulse from 'lucide-react/dist/esm/icons/heart-pulse.mjs';

/** The canonical composition: header with an icon, content, footer. */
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
      <CardFooter>
        <span className="text-xs text-neutral-10">Recorded 6:04 AM</span>
      </CardFooter>
    </Card>
  );
}

/** The primary variant axis — border, shadow, and tinted-surface treatments. */
export function Variants() {
  return (
    <div className="flex flex-col gap-4">
      <Card variant="default">
        <CardContent>
          <p className="text-sm font-medium text-neutral-12">Default</p>
          <p className="text-xs text-neutral-11">Bordered surface on the page background.</p>
        </CardContent>
      </Card>
      <Card variant="subtle">
        <CardContent>
          <p className="text-sm font-medium text-neutral-12">Elevated</p>
          <p className="text-xs text-neutral-11">Lifted with a shadow — use for overlays.</p>
        </CardContent>
      </Card>
      <Card variant="subtle">
        <CardContent>
          <p className="text-sm font-medium text-neutral-12">Subtle</p>
          <p className="text-xs text-neutral-11">Tinted surface for nested or inset regions.</p>
        </CardContent>
      </Card>
    </div>
  );
}

/** CardAction pins an action to the header row, opposite the title. */
export function WithAction() {
  return (
    <Card>
      {/*
        CardAction is `ml-auto self-start`: it needs a flex row as its parent, since
        CardHeader's non-flex wrapper would stack it below the title.
      */}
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
          <Badge variant="outline" color="accent">
            −3 vs last week
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}

/** Size presets scale the internal padding of every subpart. */
export function Sizes() {
  return (
    <div className="flex flex-col gap-4">
      <Card size="sm">
        <CardContent>
          <p className="text-sm text-neutral-12">Small — dense list rows and compact tiles.</p>
        </CardContent>
      </Card>
      <Card size="md">
        <CardContent>
          <p className="text-sm text-neutral-12">Medium — the default.</p>
        </CardContent>
      </Card>
      <Card size="lg">
        <CardContent>
          <p className="text-sm text-neutral-12">Large — page-level panels.</p>
        </CardContent>
      </Card>
    </div>
  );
}
