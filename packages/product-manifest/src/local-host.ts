/**
 * Local hosts: how a product is named on a developer's machine, by hostname, behind one front door
 * (`scripts/dev/front-door.mjs`). It imports nothing; schemas read it to derive local origins.
 */

/** The front door's port; `gen:topology` refuses to run when it differs from `ports.mjs`. */
export const LOCAL_FRONT_DOOR_PORT = 1900;

/** Dev slots a machine runs at once; `MAX_SLOTS` in `dev-ports.mjs` must equal it. */
export const LOCAL_DEV_SLOTS = 3;

export const viteLabel = (id: string): string => `${id}-vite`;

function assertSlot(slot: number): void {
  if (!Number.isSafeInteger(slot) || slot < 0) {
    throw new RangeError(`dev slot must be a non-negative integer, got ${slot}`);
  }
}

export function localHostname(label: string, slot = 0): string {
  assertSlot(slot);
  return slot === 0 ? `${label}.localhost` : `${label}.s${slot}.localhost`;
}

export function localOrigin(label: string, slot = 0): string {
  return `http://${localHostname(label, slot)}:${LOCAL_FRONT_DOOR_PORT}`;
}

const LOCAL_HOST = /^([a-z0-9-]+)(?:\.s([1-9]\d*))?\.localhost(:\d+)?$/;

/** The slot a local host names, or null; `.s0.` is not a slot label, since slot 0 is bare. */
export function parseLocalHost(host: string): { slot: number; slotZeroHost: string } | null {
  const match = LOCAL_HOST.exec(host.trim().toLowerCase());
  if (!match) return null;
  return {
    slot: match[2] ? Number(match[2]) : 0,
    slotZeroHost: `${match[1]}.localhost${match[3] ?? ''}`,
  };
}

const SLOT_ZERO_ORIGIN = /^(https?:\/\/[a-z0-9-]+)(\.localhost)(?=[:/?#]|$)/i;

export function withLocalSlot(url: string, slot: number): string {
  assertSlot(slot);
  if (slot === 0) return url;
  return url.replace(SLOT_ZERO_ORIGIN, (_m: string, head: string, tail: string) => {
    return `${head}.s${slot}${tail}`;
  });
}

/** The slot a `DEV_SLOT` value names. Anything but digits throws, rather than aim at slot 0. */
export function parseDevSlot(raw: string | undefined): number {
  if (raw === undefined || raw === '') return 0;
  const slot = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(slot)) {
    throw new RangeError(`DEV_SLOT must be a non-negative integer, got ${JSON.stringify(raw)}`);
  }
  return slot;
}

export const PUBLIC_BASE_VAR = 'STACK_PUBLIC_BASE';

const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
const SLUG_ONLY = new RegExp(`^${SLUG}$`);

const PUBLIC_BASE = new RegExp(`^--${SLUG}(?:\\.${SLUG}){2,}$`);

export function parsePublicBase(raw: string | undefined): string | null {
  if (raw === undefined || raw === '') return null;
  if (!PUBLIC_BASE.test(raw) || raw.endsWith('.localhost')) {
    throw new RangeError(
      `${PUBLIC_BASE_VAR} must look like --<stack>.<zone> (--pr-12.example.dev), got ${JSON.stringify(raw)}`
    );
  }
  return raw;
}

function assertPublicBase(base: string): void {
  if (parsePublicBase(base) === null) {
    throw new RangeError(`${PUBLIC_BASE_VAR} must look like --<stack>.<zone>, got ""`);
  }
}

export function publicOrigin(label: string, base: string): string {
  assertPublicBase(base);
  return `https://${label}${base}`;
}

export function parsePublicHost(host: string, base: string): { slotZeroHost: string } | null {
  assertPublicBase(base);
  const name = host.trim().toLowerCase();
  if (!name.endsWith(base)) return null;
  const label = name.slice(0, -base.length);
  if (!SLUG_ONLY.test(label)) return null;
  return { slotZeroHost: `${label}.localhost:${LOCAL_FRONT_DOOR_PORT}` };
}

const SLOT_ZERO_ORIGIN_WITH_PORT = /^https?:\/\/([a-z0-9-]+)\.localhost(?::\d+)?(?=[/?#]|$)/i;

export function withPublicBase(url: string, base: string): string {
  assertPublicBase(base);
  return url.replace(SLOT_ZERO_ORIGIN_WITH_PORT, (_m: string, label: string) =>
    publicOrigin(label.toLowerCase(), base)
  );
}
