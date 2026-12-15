import { ChartFrame } from '@workers/react-ui';

const BARS = [40, 64, 52, 88, 70, 46, 60, 74, 58, 82];

/**
 * `children` is a function, not a node — the frame must measure before it can
 * size anything. Passing an element renders nothing.
 */
export function Default() {
  return (
    <div className="w-full max-w-md">
      <ChartFrame>
        {({ height, maxBars }) => (
          <div className="flex items-end gap-1" style={{ height }}>
            {BARS.slice(0, Math.min(maxBars, BARS.length)).map((h, i) => (
              <div
                key={i}
                className="flex-1 rounded-control bg-chart-1"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
        )}
      </ChartFrame>
    </div>
  );
}

/**
 * The ratio axis. `auto` (the default) is 4:3 below md and 16:9 at or above:
 * a phone has vertical space to spend, a wide column does not.
 */
export function Ratios() {
  return (
    <div className="flex w-full max-w-lg flex-col gap-4">
      {(['tall', 'wide'] as const).map((ratio) => (
        <div key={ratio}>
          <span className="text-xs text-neutral-11">ratio={ratio}</span>
          <ChartFrame ratio={ratio} variant="framed" maxHeight={200}>
            {({ height, ticks }) => (
              <div className="flex flex-col justify-between" style={{ height }}>
                <div className="flex flex-1 items-end gap-1">
                  {BARS.map((h, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-control bg-chart-1"
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
                <span className="pt-1 text-xs text-neutral-11">{ticks} ticks at this width</span>
              </div>
            )}
          </ChartFrame>
        </div>
      ))}
    </div>
  );
}

/**
 * `maxBars` is the half a stylesheet cannot do: ninety bars is a legible chart
 * at 1280px and a grey smear at 390px, and no CSS rule can drop rows.
 */
export function BarBudget() {
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="w-full max-w-xs">
        <ChartFrame minBarWidth={14}>
          {({ maxBars }) => (
            <p className="text-sm text-neutral-12">
              Narrow: <span className="font-semibold tabular-nums">{maxBars}</span> bars fit
            </p>
          )}
        </ChartFrame>
      </div>
      <div className="w-full">
        <ChartFrame minBarWidth={14}>
          {({ maxBars }) => (
            <p className="text-sm text-neutral-12">
              Wide: <span className="font-semibold tabular-nums">{maxBars}</span> bars fit
            </p>
          )}
        </ChartFrame>
      </div>
    </div>
  );
}

/** `framed` when there is no enclosing card to sit inside. */
export function Framed() {
  return (
    <div className="w-full max-w-md">
      <ChartFrame variant="framed" ratio="wide" maxHeight={180}>
        {({ height }) => (
          <div className="flex items-end gap-1" style={{ height }}>
            {BARS.map((h, i) => (
              <div
                key={i}
                className="flex-1 rounded-control bg-chart-2"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
        )}
      </ChartFrame>
    </div>
  );
}
