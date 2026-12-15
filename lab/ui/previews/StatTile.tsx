import { StatGrid, StatTile } from '@workers/react-ui';

/** The canonical use: KPI tiles in a `StatGrid`, each with its context line. */
export function Default() {
  return (
    <StatGrid>
      <StatTile label="Uptime" value="99.94%" sub="probe-observed" />
      <StatTile label="Requests" value="18k" sub="221 errors" />
      <StatTile label="Error rate" value="1.20%" sub="9 server · 212 client" />
      <StatTile label="p95 latency" value="284ms" sub="max 2.1s" />
    </StatGrid>
  );
}

/**
 * An unmeasured figure is the caller's em dash, never a zero: `0%` is a real
 * reading and a tile must not invent it.
 */
export function Unmeasured() {
  return (
    <StatGrid>
      <StatTile label="Uptime" value="—" sub="no probes yet" />
      <StatTile label="p95 latency" value="—" sub="not measured" />
    </StatGrid>
  );
}

/** A child draws under the figure: a trend, or a key for it. */
export function WithTrend() {
  return (
    <StatGrid>
      <StatTile label="Lanes busy" value="3 of 6" sub="2 runs waiting">
        <svg role="img" aria-label="Busy lanes" width="96" height="28" viewBox="0 0 96 28">
          <path
            d="M0,20L16,12L32,16L48,6L64,10L80,3L96,8"
            fill="none"
            stroke="var(--chart-1)"
            strokeWidth="1.5"
          />
        </svg>
      </StatTile>
    </StatGrid>
  );
}
