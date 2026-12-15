/**
 * Parses a KV or string flag: `true` or `1`, case- and whitespace-tolerant, is on; else off.
 * The kill-switch and feature flags share it, so a hand-typed `True` works everywhere.
 */
export function parseFlag(raw: string | null | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'true' || v === '1';
}
