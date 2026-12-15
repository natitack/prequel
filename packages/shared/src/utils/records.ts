/** Whether `value` is an object with string keys: not null, and not an array. */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A Worker's env as one record of its bindings and vars, for a name chosen at run time. `V` is what
 * the caller reads each value as; a name the env does not hold reads `undefined`.
 */
export function envRecord<V = unknown>(env: object): Readonly<Record<string, V | undefined>> {
  return env as Readonly<Record<string, V | undefined>>;
}
