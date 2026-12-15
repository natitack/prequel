/**
 * Dependency ranges for a scaffolded `package.json`: the repo's range wins over the template's.
 */

export interface DeclaredDependencies {
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}

export type DependencyRanges = ReadonlyMap<string, readonly string[]>;

export function collectDependencyRanges(
  manifests: readonly DeclaredDependencies[]
): Map<string, string[]> {
  const ranges = new Map<string, string[]>();
  for (const manifest of manifests) {
    for (const block of [manifest.dependencies, manifest.devDependencies]) {
      for (const [name, range] of Object.entries(block ?? {})) {
        const seen = ranges.get(name) ?? [];
        if (!seen.includes(range)) seen.push(range);
        ranges.set(name, seen);
      }
    }
  }
  return ranges;
}

const SEMVER_RANGE = /^[\^~]?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;

/** Sort key for a `^x.y.z` / `~x.y.z` / `x.y.z` range; a prerelease sorts below its release. */
function rangeKey(range: string): [number, number, number, number] | null {
  const match = SEMVER_RANGE.exec(range);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3]), match[4] ? 0 : 1];
}

/** Highest of `ranges` by version, as syncpack requires; null when none is a semver range. */
export function highestRange(ranges: readonly string[]): string | null {
  let best: { range: string; key: [number, number, number, number] } | null = null;
  for (const range of ranges) {
    const key = rangeKey(range);
    if (!key) continue;
    if (best === null || compareKeys(key, best.key) > 0) best = { range, key };
  }
  return best?.range ?? null;
}

function compareKeys(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return (a[i] as number) - (b[i] as number);
  }
  return 0;
}

/** `template` with each range replaced by the repo's highest; undeclared packages keep theirs. */
export function alignRanges(
  template: Readonly<Record<string, string>>,
  live: DependencyRanges
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(template).map(([name, range]) => [
      name,
      highestRange(live.get(name) ?? []) ?? range,
    ])
  );
}
