/**
 * Tracked markdown that is not repository documentation: `excludedTrees` in doc-oracle.json.
 * A glob is repo-relative: `*` is one path segment, `**` any depth.
 */

/** @param {string} glob */
function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    if (glob.startsWith('**', i)) {
      re += '.*';
      i += 1;
    } else if (glob[i] === '*') {
      re += '[^/]*';
    } else {
      re += glob[i].replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${re}$`);
}

/** @param {{ excludedTrees?: { glob: string }[] }} ledger */
const matchers = (ledger) =>
  (ledger.excludedTrees ?? []).map((entry) => ({ entry, re: globToRegExp(entry.glob) }));

/** A predicate: is this repo-relative path inside an excluded tree? */
export function excludedDocFilter(ledger) {
  const all = matchers(ledger);
  return (file) => all.some(({ re }) => re.test(file));
}

/** The entries that exclude no tracked `.md` file — dead, so the oracle says so. */
export function deadExclusions(ledger, tracked) {
  const docs = tracked.filter((file) => file.endsWith('.md'));
  return matchers(ledger)
    .filter(({ re }) => !docs.some((file) => re.test(file)))
    .map(({ entry }) => entry);
}
