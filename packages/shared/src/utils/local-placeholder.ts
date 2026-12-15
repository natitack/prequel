/**
 * The value a local stack gets for a secret it has no real value for. Leaving a required secret
 * unset would fail every request at the env validator, so the placeholder lets the worker boot.
 */
export const LOCAL_PLACEHOLDER_SECRET = 'local-dev-placeholder-not-a-real-key';

/** True when a secret is absent or the placeholder, so its feature counts as unconfigured. */
export function isPlaceholderSecret(value: string | undefined | null): boolean {
  return !value || value === LOCAL_PLACEHOLDER_SECRET;
}
