/**
 * Dev-port allocation for a new product, derived from the ports claimed on disk.
 */

/** The three dev ports a SPA product claims. */
export interface PortTriple {
  worker: number;
  inspector: number;
  vite: number;
}

export type ClaimedPorts = Record<keyof PortTriple, readonly number[]>;

/** Bounds per kind: a candidate outside its range is an error, not a collision. */
export const PORT_RANGES: Record<keyof PortTriple, readonly [number, number]> = {
  worker: [8790, 8899],
  inspector: [9230, 9299],
  vite: [5170, 5199],
};

/** Ports in no wrangler config: the dev front door and the design lab (scripts/lib/ports.mjs). */
export const RESERVED_PORTS: readonly number[] = [1900, 5199];

export interface AllocateOptions {
  reserved?: readonly number[];
  /** Ports this product owns on disk; passing them keeps allocation idempotent. */
  existing?: Partial<PortTriple>;
  pinned?: Partial<PortTriple>;
}

/** `max + 2` striding by 2, else the first port with both neighbours free. */
function nextPort(kind: keyof PortTriple, taken: ReadonlySet<number>): number {
  const [lo, hi] = PORT_RANGES[kind];
  const inRange = [...taken].filter((p) => p >= lo && p <= hi);
  let candidate = (inRange.length > 0 ? Math.max(...inRange) : lo - 2) + 2;
  while (taken.has(candidate)) candidate += 2;
  if (candidate <= hi) return candidate;
  for (let p = lo; p < hi; p++) {
    if (!taken.has(p - 1) && !taken.has(p) && !taken.has(p + 1)) return p;
  }
  throw new Error(
    `scaffold: no free ${kind} port left in ${lo}-${hi} (claimed: ${inRange.sort((a, b) => a - b).join(', ')})`
  );
}

export function allocatePorts(claimed: ClaimedPorts, options: AllocateOptions = {}): PortTriple {
  const { reserved = RESERVED_PORTS, existing = {}, pinned = {} } = options;
  const kinds: (keyof PortTriple)[] = ['worker', 'inspector', 'vite'];
  const result = {} as PortTriple;

  for (const kind of kinds) {
    const own = existing[kind];
    const taken = new Set<number>([
      ...claimed[kind].filter((p) => p !== own),
      ...reserved,
      // Siblings in this triple count as taken, so a pin cannot collide with them.
      ...kinds.filter((k) => k in result).map((k) => result[k]),
    ]);

    if (own !== undefined) {
      result[kind] = own;
      continue;
    }

    const pin = pinned[kind];
    if (pin !== undefined) {
      if (taken.has(pin)) {
        throw new Error(`scaffold: ${kind} port ${pin} is already claimed`);
      }
      const [lo, hi] = PORT_RANGES[kind];
      if (pin < lo || pin > hi) {
        throw new Error(`scaffold: ${kind} port ${pin} is outside the ${lo}-${hi} range`);
      }
      result[kind] = pin;
      continue;
    }

    result[kind] = nextPort(kind, taken);
  }

  return result;
}
