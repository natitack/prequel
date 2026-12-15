// Pure, so it runs inside workerd. It only adds tolerance on a host known to be slow.

const BASE_BUDGET_MS = 120_000;

// Mirrors the slow-fs list in scripts/dev/dev-start.sh; keep the two in step.
const SLOW_FS_TYPES = new Set([
  'virtiofs',
  'cifs',
  'smb3',
  'nfs',
  'nfs4',
  'fuse.drvfs',
  'fuse.sshfs',
]);

const FAST_FS_TYPES = new Set(['ext4', 'xfs', 'btrfs', 'tmpfs', 'overlay']);

const SLOW_FACTOR = 6;

/**
 * `9p` and the slow-fs types scale ×6. `0x01021997` (WSL) matches as a substring.
 */
export function scaledHookBudget(fsType: string): number {
  const factor =
    fsType === '9p' || fsType.includes('0x01021997') || SLOW_FS_TYPES.has(fsType)
      ? SLOW_FACTOR
      : FAST_FS_TYPES.has(fsType)
        ? 1
        : 1;
  return BASE_BUDGET_MS * factor;
}

// Bindings arrive through miniflare, not process.env.
export function warmUpBudget(env?: { WARM_UP_BUDGET?: unknown }): number {
  if (env && typeof env.WARM_UP_BUDGET === 'string') {
    return Number(JSON.parse(env.WARM_UP_BUDGET));
  }
  return 120_000;
}
