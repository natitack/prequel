#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Keep the Actions cache under GitHub's 10 GB per-repo cap.
#
#   bash scripts/ci/prune-actions-caches.sh [--dry-run] [--keep N]
#
# Keys are immutable, so each lockfile change leaves an entry; eviction at the cap costs CI minutes.

# Prefixes come from the workflows' `key:` expressions; `node-cache-` is listed by hand.
#
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DRY_RUN=false
KEEP=2

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=true; shift ;;
    --keep) KEEP="${2:?--keep needs a value}"; shift 2 ;;
    --keep=*) KEEP="${1#*=}"; shift ;;
    -h|--help) sed -n '2,6p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

case "$KEEP" in
  ''|*[!0-9]*) echo "--keep must be a non-negative integer, got '$KEEP'" >&2; exit 2 ;;
esac
if [ "$KEEP" -lt 1 ]; then
  echo "--keep must be at least 1: pruning a prefix to zero guarantees a cold miss." >&2
  exit 2
fi

# `PRUNE_CACHES_FIXTURE` feeds bucketing a JSON fixture instead of the live API; implies --dry-run.
FIXTURE="${PRUNE_CACHES_FIXTURE:-}"
if [ -n "$FIXTURE" ]; then
  DRY_RUN=true
  GITHUB_REPOSITORY="${GITHUB_REPOSITORY:-fixture/fixture}"
fi

# `gh repo view` names the repo from the checkout; `GITHUB_REPOSITORY` exists only on a runner.
if [ -z "${GITHUB_REPOSITORY:-}" ]; then
  GITHUB_REPOSITORY="$(gh repo view --json nameWithOwner --jq .nameWithOwner 2>/dev/null || true)"
  [ -n "$GITHUB_REPOSITORY" ] && echo "repo: $GITHUB_REPOSITORY (from gh)"
fi
: "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is unset and \`gh repo view\` could not answer — run \`gh auth login\`, or set it explicitly}"

derive_prefixes() {
  grep -rhoE '^[[:space:]]*key:[[:space:]]*[A-Za-z0-9._-]+\$\{\{' \
    "$REPO_ROOT/.github/workflows" "$REPO_ROOT/.github/actions" 2>/dev/null \
    | sed -E 's/^[[:space:]]*key:[[:space:]]*//; s/\$\{\{.*$//' || true
  echo 'node-cache-'
}

mapfile -t PREFIXES < <(derive_prefixes | sort -u)
if [ "${#PREFIXES[@]}" -eq 0 ]; then
  echo "::error::derived zero cache prefixes — the grep in derive_prefixes stopped matching." >&2
  exit 1
fi

echo "managed prefixes (${#PREFIXES[@]}), keeping newest $KEEP of each:"
printf '  %s\n' "${PREFIXES[@]}"
echo

if [ -n "$FIXTURE" ]; then
  CACHES="$(jq -c '.' "$FIXTURE")"
else
  CACHES="$(gh api --paginate "/repos/${GITHUB_REPOSITORY}/actions/caches?per_page=100" \
    --jq '.actions_caches[] | {key, id, ref, size: .size_in_bytes, created: .created_at}' \
    | jq -sc '.')"
fi

TOTAL_BEFORE=$(jq '[.[].size] | add // 0' <<<"$CACHES")
printf 'cache in use: %s GB across %s entries\n\n' \
  "$(jq -rn --argjson b "$TOTAL_BEFORE" '$b/1073741824*100|round/100')" \
  "$(jq 'length' <<<"$CACHES")"

ALL_PREFIXES="$(printf '%s\n' "${PREFIXES[@]}" | jq -R . | jq -sc .)"
DELETE_LIST=""
FREED=0

for prefix in "${PREFIXES[@]}"; do
  # Longest match wins. `. as $q` is load-bearing: `$k | startswith(.)` is always true.
  members="$(jq -c --arg p "$prefix" --argjson all "$ALL_PREFIXES" '
    map(select(.key | startswith($p)))
    | map(select(
        .key as $k
        | ($all
           | map(select(. as $q | ($k | startswith($q)) and (($q | length) > ($p | length))))
           | length) == 0
      ))
    | sort_by(.created) | reverse
  ' <<<"$CACHES")"

  n=$(jq 'length' <<<"$members")
  if [ "$n" -eq 0 ]; then continue; fi

  doomed="$(jq -c --argjson keep "$KEEP" '.[$keep:]' <<<"$members")"
  d=$(jq 'length' <<<"$doomed")
  freed=$(jq '[.[].size] | add // 0' <<<"$doomed")
  FREED=$((FREED + freed))

  kept=$((n < KEEP ? n : KEEP))
  printf '%-34s %2d entries, keep %d, delete %2d (%5d MB)\n' \
    "$prefix" "$n" "$kept" "$d" "$((freed / 1048576))"

  if [ "$d" -gt 0 ]; then
    DELETE_LIST="${DELETE_LIST}$(jq -r '.[] | "\(.id)\t\(.key)"' <<<"$doomed")"$'\n'
  fi
done

echo
printf 'would free %d MB -> %s GB remaining\n' \
  "$((FREED / 1048576))" \
  "$(jq -rn --argjson b "$TOTAL_BEFORE" --argjson f "$FREED" '($b-$f)/1073741824*100|round/100')"

if [ -z "${DELETE_LIST//[[:space:]]/}" ]; then
  echo "nothing to prune."
  exit 0
fi

if [ "$DRY_RUN" = true ]; then
  echo
  echo "--dry-run: no deletions performed. Entries that would go:"
  printf '%s' "$DELETE_LIST" | while IFS=$'\t' read -r id key; do
    [ -n "$id" ] && echo "  $key"
  done
  exit 0
fi

echo
# Deletes by id: a key exists once per ref scope, and `DELETE ?key=` would take a PR branch's copy.
FAILED=0
while IFS=$'\t' read -r id key; do
  [ -n "$id" ] || continue
  if gh api -X DELETE "/repos/${GITHUB_REPOSITORY}/actions/caches/${id}" >/dev/null 2>&1; then
    echo "deleted: $key"
  else
    echo "FAILED:  $key"
    FAILED=$((FAILED + 1))
  fi
done <<<"$DELETE_LIST"

# Failures are not swallowed: a pruner that cannot delete looks like one with nothing to do.
if [ "$FAILED" -gt 0 ]; then
  echo "::error::$FAILED cache deletion(s) failed — check the token's actions:write scope."
  exit 1
fi

echo "done."
