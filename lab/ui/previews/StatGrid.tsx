import { StatGrid } from '@workers/react-ui';

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control border border-border-structural bg-surface-page p-3">
      <div className="text-xs font-semibold uppercase tracking-wider text-neutral-11">{label}</div>
      <div className="text-xl font-semibold text-neutral-12">{value}</div>
    </div>
  );
}

/** The canonical use: a row of KPI tiles. Two across, four at md. */
export function Default() {
  return (
    <StatGrid>
      <Tile label="Sessions" value="4" />
      <Tile label="Active" value="3h 12m" />
      <Tile label="Distance" value="28.4 km" />
      <Tile label="Calories" value="2,140" />
    </StatGrid>
  );
}

/**
 * It caps at four across. A fifth tile wraps to a second row rather than
 * shrinking a number below legibility — which is the whole reason this is a
 * component and not a class string.
 */
export function Overflow() {
  return (
    <StatGrid>
      <Tile label="Sessions" value="4" />
      <Tile label="Active" value="3h 12m" />
      <Tile label="Distance" value="28.4 km" />
      <Tile label="Calories" value="2,140" />
      <Tile label="Avg HR" value="148 bpm" />
    </StatGrid>
  );
}

/** `as="dl"` when the tiles are genuinely label/value pairs. */
export function DescriptionList() {
  return (
    <StatGrid as="dl">
      {[
        ['Fastest pace', '4:52 /km'],
        ['Longest run', '18.1 km'],
        ['Biggest week', '46.3 km'],
        ['Latest run', 'Jul 28'],
      ].map(([label, value]) => (
        <div
          key={label}
          className="rounded-control border border-border-structural bg-surface-page p-3"
        >
          <dt className="text-xs font-semibold uppercase tracking-wider text-neutral-11">
            {label}
          </dt>
          <dd className="text-xl font-semibold text-neutral-12">{value}</dd>
        </div>
      ))}
    </StatGrid>
  );
}
