import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import v8 from '@vitest/coverage-v8';

// Keys a child's entry apart from the in-process one, whose ranges index vite's transform of the
// file; vitest drops the query when it reads the file.
const CHILD_QUERY = '?vitest-child-process';

/** The largest range end in a V8 script coverage: the length of the text V8 ran. */
function ranLength(functions) {
  let length = 0;
  for (const fn of functions)
    for (const range of fn.ranges) length = Math.max(length, range.endOffset);
  return length;
}

function fileLength(path) {
  try {
    return readFileSync(path, 'utf8').length;
  } catch {
    return -1;
  }
}

const span = ({ start, end }) => `${start.line}:${start.column}-${end.line}:${end.column}`;
const LOCATED = [
  ['statementMap', 's', (entry) => entry],
  ['fnMap', 'f', (entry) => entry.loc],
  ['branchMap', 'b', (entry) => entry.locations[0]],
];

/** Each entry's id by its start, or null where two entries share a start. */
function byStart(map, locate) {
  const ids = new Map();
  for (const [id, entry] of Object.entries(map)) {
    const { line, column } = locate(entry).start;
    const key = `${line}:${column}`;
    ids.set(key, ids.has(key) ? null : id);
  }
  return ids;
}

// Vite's source map can end an in-process location a few columns off the raw parse's, near a
// dynamic `import()`. istanbul merges on the whole span, so such a pair would count twice; an
// entry alone at its start on both sides, with no exact twin, takes the in-process span.
function align(child, own) {
  for (const [name, hits, locate] of LOCATED) {
    const ownSpans = new Set(Object.values(own[name]).map((e) => span(locate(e))));
    const childSpans = new Set(Object.values(child[name]).map((e) => span(locate(e))));
    const ownStarts = byStart(own[name], locate);
    for (const [start, id] of byStart(child[name], locate)) {
      const ownId = ownStarts.get(start);
      if (id == null || ownId == null) continue;
      const theirs = own[name][ownId];
      if (ownSpans.has(span(locate(child[name][id])))) continue;
      if (childSpans.has(span(locate(theirs)))) continue;
      if (child[hits][id]?.length !== own[hits][ownId]?.length) continue;
      child[name][id] = theirs;
    }
  }
}

async function getProvider() {
  const { V8CoverageProvider } = await import('@vitest/coverage-v8/dist/provider.js');

  class ChildCoverageProvider extends V8CoverageProvider {
    readCoverageFiles({ onFileRead, ...rest }) {
      const lengths = new Map();
      const lengthOf = (path) => {
        if (!lengths.has(path)) lengths.set(path, fileLength(path));
        return lengths.get(path);
      };
      const warned = new Set();
      const rekey = (script) => {
        if (!script.isExtendedContext) return [script];
        const path = fileURLToPath(script.url);
        if (!this.isIncluded(path) || lengthOf(path) < 0) return [];
        if (ranLength(script.functions) !== lengthOf(path)) {
          if (!warned.has(path)) {
            warned.add(path);
            this.ctx.logger.warn(
              `Child-process coverage of ${path} is dropped: the child ran text other than the file's.`
            );
          }
          return [];
        }
        return [{ ...script, url: `${script.url}${CHILD_QUERY}` }];
      };
      return super.readCoverageFiles({
        ...rest,
        onFileRead: (coverage) =>
          onFileRead({ ...coverage, result: coverage.result.flatMap(rekey) }),
      });
    }

    // Called per project and environment: a child aligns only with its group's in-process entries.
    async convertCoverage({ result }, project, environment) {
      const fromChild = (script) => script.url.endsWith(CHILD_QUERY);
      const convert = (scripts) => super.convertCoverage({ result: scripts }, project, environment);
      const own = await convert(result.filter((script) => !fromChild(script)));
      const child = await convert(result.filter(fromChild));
      const ownFiles = new Set(own.files());
      for (const path of child.files()) {
        if (ownFiles.has(path))
          align(child.fileCoverageFor(path).data, own.fileCoverageFor(path).data);
      }
      own.merge(child);
      return own;
    }
  }

  return new ChildCoverageProvider();
}

/**
 * `@vitest/coverage-v8`, with a child process's coverage mapped apart from in-process coverage. The
 * worker's calls keep their inspector session on the package's own object, which no reset re-runs.
 */
export default {
  startCoverage: v8.startCoverage.bind(v8),
  takeCoverage: v8.takeCoverage.bind(v8),
  stopCoverage: v8.stopCoverage.bind(v8),
  getProvider,
};
