/** Git's empty tree: the pre-push hook's base while origin has no main, so every file is new. */
export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/**
 * What a change is measured from: the empty tree as itself, any other `base` as its merge base with
 * HEAD. `git` runs a git command and returns its stdout; `cannot` says what fails without a base.
 */
export function mergeBase(git, base, cannot) {
  if (base === EMPTY_TREE) return base;
  try {
    return git(['merge-base', base, 'HEAD']).trim();
  } catch {
    throw new Error(
      `no merge base between ${base} and HEAD, so ${cannot}. ` +
        `Fetch it (git fetch origin main), or name one with --base <ref>.`
    );
  }
}
