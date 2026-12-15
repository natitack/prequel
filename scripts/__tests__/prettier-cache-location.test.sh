#!/usr/bin/env bash
# Can a plain `prettier` still run after the gate writes its cache?
#
#
#
# Prettier reads `--cache-location` as a file, eslint as a directory; both are passed here.
#
#

# The default cache is a directory, so whichever tool ran second broke the other with ENOTDIR.
#
#   [error] ENOTDIR: not a directory, stat '…/prettier/.prettier-cache'
#
# `--no-cache` cannot avoid it: the location resolves before the flag is read.
#
# The flags come out of package.json, so any explicit location in it fails this suite.
set -uo pipefail

cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"
PRETTIER="$ROOT/node_modules/.bin/prettier"

PASS=0
FAIL=0
ok() {
  echo "ok   [$1]"
  PASS=$((PASS + 1))
}
no() {
  echo "NOT OK [$1] — $2"
  FAIL=$((FAIL + 1))
}

if [ ! -x "$PRETTIER" ]; then
  echo "SKIP — no prettier binary at $PRETTIER (run pnpm install)"
  exit 0
fi

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/prettier-cache-test.XXXXXX")
trap 'rm -rf "$TMPROOT"' EXIT

# A hermetic fixture with its own node_modules, so the real cache is never touched.
#
mkdir -p "$TMPROOT/work/node_modules"
printf '{ "name": "prettier-cache-fixture", "version": "1.0.0" }\n' > "$TMPROOT/work/package.json"
printf '{ "a": 1 }\n' > "$TMPROOT/work/sample.json"

# Every prettier invocation in package.json, in `scripts` and `lint-staged` alike, at any depth.
#
#
# Prints one line per invocation: `<location-or-empty>\t<invocation>`.
prettier_invocations() {
  node -e '
    const fs = require("fs");
    const pkg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const out = [];
    const walk = (v) => {
      if (typeof v === "string") {
        if (/(^|\s|\/)prettier(\s|$)/.test(v)) {
          // `<default>` rather than an empty field, because the interesting
          // case is a MIX of default and explicit — and an empty line is one
          // `grep -c .` does not count, which is how the first version of this
          // reported two disagreeing locations as one.
          const m = v.match(/--cache-location\s+(\S+)/);
          out.push(`${m === null ? "<default>" : m[1]}\t${v.slice(0, 70)}`);
        }
        return;
      }
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (v !== null && typeof v === "object") { Object.values(v).forEach(walk); }
    };
    walk(pkg.scripts ?? {});
    walk(pkg["lint-staged"] ?? {});
    process.stdout.write(out.join("\n"));
  ' "$ROOT/package.json"
}

echo "── every prettier invocation in package.json, not two by name ─────────"

invocations=$(prettier_invocations)
count=$(printf '%s' "$invocations" | grep -c . || true)
if [ "$count" -ge 4 ]; then
  ok "$count prettier invocation(s) found (scripts + lint-staged)"
else
  # Vacuity guard: a suite that finds nothing must say so rather than pass.
  no "the derivation finds the invocations" "only $count found — expected at least 4 (format, format:check, and two lint-staged entries). The derivation has stopped seeing them."
fi

locations=$(printf '%s\n' "$invocations" | cut -f1 | sort -u)
distinct=$(printf '%s\n' "$locations" | grep -c . || true)
if [ "$distinct" -le 1 ]; then
  ok "all of them pass the same cache location ($(printf '%s' "$locations" | tr '\n' ' '))"
else
  no "they agree" "prettier is invoked with $distinct different cache locations: $(printf '%s' "$locations" | tr '\n' ' ') — whichever runs second loses"
fi

echo "── a gate run must not break the next plain prettier ──────────────────"

cached_at=""
while IFS= read -r loc; do
  [ -n "$loc" ] || continue
  flag=""
  [ "$loc" = "<default>" ] || flag="--cache-location $loc"
  rm -rf "$TMPROOT/work/node_modules"
  mkdir -p "$TMPROOT/work/node_modules"

  # shellcheck disable=SC2086
  (cd "$TMPROOT/work" && "$PRETTIER" --cache $flag --cache-strategy content --check sample.json) > /dev/null 2>&1

  # Read the cache before step 2: prettier deletes its cache file on a plain run.
  here=$(find "$TMPROOT/work/node_modules" -name '.prettier-cache' 2>/dev/null | head -1)
  [ -n "$here" ] && cached_at="$here"

  plain=$(cd "$TMPROOT/work" && "$PRETTIER" --check sample.json 2>&1)
  if [[ "$plain" == *ENOTDIR* || "$plain" == *"is a directory"* ]]; then
    no "a plain prettier still runs after '$loc'" "$(printf '%s' "$plain" | grep -m1 error | head -c 140)"
  elif [[ "$plain" == *"Prettier code style"* ]]; then
    ok "a plain prettier still runs after '$loc'"
  else
    no "a plain prettier still runs after '$loc'" "unexpected output: $(printf '%s' "$plain" | head -2 | tr '\n' ' ')"
  fi
done <<< "$locations"

echo "── and the cache is still a cache ─────────────────────────────────────"

if [ -n "$cached_at" ]; then
  ok "the gate wrote a cache at ${cached_at#"$TMPROOT/work/"}"
else
  no "the gate wrote a cache" "no .prettier-cache under the fixture's node_modules — --cache is doing nothing"
fi

echo "── the eslint scripts are a different tool and stay as they are ───────"

eslint_dir=$(node --input-type=module -e '
  import { readFileSync } from "node:fs";
  import { pathToFileURL } from "node:url";
  const root = process.argv[1];
  const { eslintArgv, ROOT_UNIT } = await import(pathToFileURL(`${root}/scripts/lib/lint-units.mjs`));
  const staged = JSON.parse(readFileSync(`${root}/package.json`, "utf8"))["lint-staged"] ?? {};
  const invocations = [
    ...Object.values(staged).flat().map(String).filter((v) => /eslint/.test(v)),
    eslintArgv({ dir: ROOT_UNIT, ignore: [] }).join(" "),
  ];
  console.log(invocations.filter((v) => /--cache-location\s+\S+\/(\s|$)/.test(v)).length);
' "$ROOT")
if [ "$eslint_dir" -ge 1 ] 2>/dev/null; then
  ok "$eslint_dir eslint invocation(s) still pass a directory location — eslint documents that shape"
else
  no "eslint unchanged" "expected lint-staged and the lint runner to keep eslint's trailing-slash location; found $eslint_dir"
fi

echo "────────────────────────────────────────────────────────────────────────"
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
