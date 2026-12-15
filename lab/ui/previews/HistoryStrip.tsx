import { HistoryStrip, type HistoryStripCell } from '@workers/react-ui';

// A run of equal cells, oldest first. An unmeasured cell is hollow: a gap is not a zero.

const DAYS = 30;

function uptimeDays(down: Record<number, number>, unprobed: number[] = []): HistoryStripCell[] {
  return Array.from({ length: DAYS }, (_, i) => {
    const day = `Day ${i + 1}`;
    if (unprobed.includes(i)) return { key: String(i), label: `${day} · not probed`, tone: null };
    const ratio = down[i] ?? 1;
    const tone = ratio >= 0.999 ? 'ok' : ratio >= 0.99 ? 'warn' : 'bad';
    return { key: String(i), label: `${day} · ${(ratio * 100).toFixed(2)}%`, tone };
  });
}

/** Thirty days of uptime: two bad days, one degraded, and two never probed. */
export function Uptime() {
  return (
    <div className="max-w-sm">
      <HistoryStrip
        cells={uptimeDays({ 6: 0.97, 19: 0.995, 27: 0.94 }, [0, 1])}
        label="30 days: 2 with downtime, 1 degraded, 2 not probed"
      />
    </div>
  );
}

/** In a table row, beside the product it belongs to. */
export function InARow() {
  return (
    <div className="grid max-w-md grid-cols-[8rem_1fr] items-center gap-x-3 gap-y-2 text-sm">
      <span className="text-neutral-12">Notes</span>
      <HistoryStrip cells={uptimeDays({})} label="30 days, all up" />
      <span className="text-neutral-12">Gateway</span>
      <HistoryStrip cells={uptimeDays({ 12: 0.98 })} label="30 days, 1 with downtime" />
    </div>
  );
}
