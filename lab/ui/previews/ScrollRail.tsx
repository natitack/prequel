import { Chip, ScrollRail } from '@workers/react-ui';

const METRICS = ['Pace', 'Volume', 'Efficiency', 'Steps', 'Sleep', 'Weight', 'Resting HR'];

/**
 * The canonical use: a metric rail wider than its container. The edge fade is
 * the point — a bare `overflow-x-auto` gives a touch user no hint that the
 * seventh metric exists.
 */
export function Default() {
  return (
    <div className="w-full max-w-sm">
      <ScrollRail label="Metrics">
        {METRICS.map((m, i) => (
          <Chip key={m} pressed={i === 0}>
            {m}
          </Chip>
        ))}
      </ScrollRail>
    </div>
  );
}

/** With nothing to scroll, neither fade paints. */
export function NoOverflow() {
  return (
    <div className="w-full max-w-sm">
      <ScrollRail label="Metrics">
        <Chip pressed>Pace</Chip>
        <Chip>Volume</Chip>
      </ScrollRail>
    </div>
  );
}

/**
 * The fade blends into whichever surface role the rail sits on. Getting this
 * wrong shows up as a pale band, which is why it is a named variant.
 */
export function Surfaces() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      {(['page', 'chrome', 'control'] as const).map((surface) => (
        <div
          key={surface}
          className={
            surface === 'page'
              ? 'rounded-surface bg-surface-page p-2'
              : surface === 'chrome'
                ? 'rounded-surface bg-surface-chrome p-2'
                : 'rounded-surface bg-surface-control p-2'
          }
        >
          <ScrollRail label={`Metrics on ${surface}`} surface={surface} gap="sm">
            {METRICS.map((m) => (
              <Chip key={m}>{m}</Chip>
            ))}
          </ScrollRail>
        </div>
      ))}
    </div>
  );
}

/** Snap alignment. `none` is right for a chip bar, where items are not pages. */
export function Snap() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      {(['start', 'center', 'none'] as const).map((snap) => (
        <div key={snap}>
          <span className="text-xs text-neutral-11">snap={snap}</span>
          <ScrollRail label={`Metrics ${snap}`} snap={snap} gap="sm">
            {METRICS.map((m) => (
              <Chip key={m}>{m}</Chip>
            ))}
          </ScrollRail>
        </div>
      ))}
    </div>
  );
}
