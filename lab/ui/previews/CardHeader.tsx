import { Card, CardContent, CardHeader } from '@workers/react-ui';
import Activity from 'lucide-react/dist/esm/icons/activity.mjs';
import Info from 'lucide-react/dist/esm/icons/info.mjs';
import TriangleAlert from 'lucide-react/dist/esm/icons/triangle-alert.mjs';
import CircleX from 'lucide-react/dist/esm/icons/circle-x.mjs';

// CardHeader is a Card subpart — it only makes sense inside one, so every cell
// composes it there. It renders a flex row: optional icon tile, then children
// wrapped in a `flex-1 min-w-0` div.

/** The canonical use: icon tile plus a title. */
export function Default() {
  return (
    <Card>
      <CardHeader icon={Activity}>
        <h3 className="text-lg font-semibold text-neutral-12">Morning run</h3>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-neutral-11">8.2 km at 5:12 /km.</p>
      </CardContent>
    </Card>
  );
}

/** The primary variant axis: the icon tile's five semantic tints. */
export function IconColors() {
  return (
    <div className="flex flex-col gap-3">
      {[
        { icon: Activity, iconColor: 'accent' as const, label: 'accent' },
        { icon: Info, iconColor: 'info' as const, label: 'info' },
        { icon: TriangleAlert, iconColor: 'warning' as const, label: 'warning' },
        { icon: CircleX, iconColor: 'error' as const, label: 'error' },
      ].map((row) => (
        <Card key={row.label} size="sm">
          <CardHeader icon={row.icon} iconColor={row.iconColor}>
            <h3 className="text-sm font-semibold text-neutral-12">
              iconColor=&quot;{row.label}&quot;
            </h3>
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}

/** Without an icon the header is title-only. */
export function TitleOnly() {
  return (
    <Card>
      <CardHeader>
        <h3 className="text-lg font-semibold text-neutral-12">Weekly summary</h3>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-neutral-11">No icon — the tile is simply omitted.</p>
      </CardContent>
    </Card>
  );
}

/** Children can be richer than a title — here a title with a subtitle beneath. */
export function WithSubtitle() {
  return (
    <Card>
      <CardHeader icon={Activity}>
        <h3 className="text-lg font-semibold text-neutral-12">Trail run</h3>
        <p className="text-xs text-neutral-11">Saturday · 21.4 km · 5:22 /km</p>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-neutral-11">Longest session of the block so far.</p>
      </CardContent>
    </Card>
  );
}
