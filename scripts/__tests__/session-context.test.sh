#!/usr/bin/env bash
# Tests for scripts/dev/session-context.sh, the SessionStart hook. Its output is the first thing an
# agent reads, so it must fit the timeout the harness declares and carry no conversation content.
# `bash scripts/__tests__/session-context.test.sh` exits 1 when any case is wrong.
set -uo pipefail

# Matches are `[[ $x == *y* ]]`, never `| grep -q`, which SIGPIPEs its producer under pipefail.

cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"
HOOK="$ROOT/scripts/dev/session-context.sh"

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/session-context-test.XXXXXX")
trap 'rm -rf "$TMPROOT"' EXIT

PASS=0
FAIL=0
ok() { echo "ok   [$1]"; PASS=$((PASS + 1)); }
no() { echo "NOT OK [$1] — $2"; FAIL=$((FAIL + 1)); }

# Planted in a tool's arguments and a text block: the hook's output goes straight to the agent.
SECRET='CANARY-4b7e10-DO-NOT-ECHO'

# Fixtures: two stale transcripts under one root; the newer batches two calls, so 2.00 is right.
PROJECT="$(git -C "$ROOT" rev-parse --show-toplevel | sed 's/[^a-zA-Z0-9]/-/g')"
STALE="$TMPROOT/stale/$PROJECT"
mkdir -p "$STALE"
cat > "$STALE/11111111-1111-2222-3333-444444444444.jsonl" <<FIX1
{"type":"assistant","uuid":"a1","requestId":"req_1","timestamp":"2026-01-01T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":1,"cache_creation_input_tokens":0,"cache_read_input_tokens":4999,"output_tokens":1},"content":[{"type":"tool_use","id":"x1","name":"Bash","input":{"command":"echo $SECRET"}}]}}
FIX1
cat > "$STALE/22222222-1111-2222-3333-444444444444.jsonl" <<FIX2
{"type":"assistant","uuid":"b1","requestId":"req_2","timestamp":"2026-01-02T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":1,"cache_creation_input_tokens":0,"cache_read_input_tokens":11999,"output_tokens":1},"content":[{"type":"tool_use","id":"y1","name":"Bash","input":{"command":"ls"}},{"type":"tool_use","id":"y2","name":"Read","input":{"file_path":"$SECRET"}}]}}
FIX2
touch -d '2026-01-01T00:00:00Z' "$STALE/11111111-1111-2222-3333-444444444444.jsonl"
touch -d '2026-01-02T00:00:00Z' "$STALE/22222222-1111-2222-3333-444444444444.jsonl"
OTHER="$TMPROOT/stale/-another-worktree"
mkdir -p "$OTHER"
sed 's/req_2/req_4/; s/"b1"/"d1"/' "$STALE/22222222-1111-2222-3333-444444444444.jsonl" \
  > "$OTHER/44444444-1111-2222-3333-444444444444.jsonl"
touch -d '2026-01-05T00:00:00Z' "$OTHER/44444444-1111-2222-3333-444444444444.jsonl"

# Over budget, and sparse: a correct hook refuses it on its stat alone and never opens it.
BIG="$TMPROOT/big/$PROJECT"
mkdir -p "$BIG"
cat > "$BIG/33333333-1111-2222-3333-444444444444.jsonl" <<FIX3
{"type":"assistant","uuid":"c1","requestId":"req_3","timestamp":"2026-01-03T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":1,"cache_creation_input_tokens":0,"cache_read_input_tokens":9,"output_tokens":1},"content":[{"type":"text","text":"$SECRET"}]}}
FIX3
truncate -s 200M "$BIG/33333333-1111-2222-3333-444444444444.jsonl"
touch -d '2026-01-03T00:00:00Z' "$BIG/33333333-1111-2222-3333-444444444444.jsonl"

mkdir -p "$TMPROOT/empty"

# The wiring, read from the harness settings: the suite fails if the entry no longer runs this
# hook or declares no timeout.
SETTINGS="$ROOT/.claude/settings.json"
HOOK_CMD=$(jq -r '[.hooks.SessionStart[]?.hooks[]? | select(.type == "command") | .command][0] // empty' "$SETTINGS" 2>/dev/null)
HOOK_TIMEOUT=$(jq -r '[.hooks.SessionStart[]?.hooks[]? | .timeout | numbers][0] // empty' "$SETTINGS" 2>/dev/null)
HOOK_REL=""
[[ $HOOK_CMD =~ (scripts/[A-Za-z0-9._/-]+\.sh) ]] && HOOK_REL="${BASH_REMATCH[1]}"
if [[ "$HOOK_REL" != "scripts/dev/session-context.sh" || ! -f "$ROOT/$HOOK_REL" ]]; then
  no "settings wiring" ".claude/settings.json's SessionStart entry does not run scripts/dev/session-context.sh (command: ${HOOK_CMD:-none})"
else
  ok ".claude/settings.json's SessionStart entry runs the script under test, and it exists"
fi
if ! [[ $HOOK_TIMEOUT =~ ^[0-9]+$ ]] || ((HOOK_TIMEOUT < 2)); then
  no "settings timeout" ".claude/settings.json declares no usable SessionStart timeout (read: ${HOOK_TIMEOUT:-none})"
  HOOK_TIMEOUT=10
else
  ok ".claude/settings.json declares the SessionStart timeout this suite budgets against"
fi

# The timeout is an assertion, at 80% of the declared one, since an overrun hook loses every line.
# CLAUDE_CODE_SESSION_ID is unset so the harness's own id cannot reach the fixture.
BUDGET_S=$((HOOK_TIMEOUT * 8 / 10))
hook() {
  local root="$1"
  shift
  env -u CLAUDE_CODE_SESSION_ID "$@" SESSION_CONTEXT_TRANSCRIPT_ROOT="$root" \
    timeout "$BUDGET_S" bash "$HOOK" 2>/dev/null
}

# The prose the agent actually receives, unwrapped from the envelope.
ctx() { printf '%s' "$1" | jq -r '.hookSpecificOutput.additionalContext' 2>/dev/null; }

# 1. The envelope and exit 0; everything below reads through jq.
for label in stale big empty; do
  case "$label" in
    stale) r="$TMPROOT/stale" ;;
    big) r="$TMPROOT/big" ;;
    *) r="$TMPROOT/empty" ;;
  esac
  out=$(hook "$r")
  status=$?
  event=$(printf '%s' "$out" | jq -r '.hookSpecificOutput.hookEventName' 2>/dev/null)
  if [ "$status" -eq 124 ]; then
    no "envelope ($label)" "the hook did not finish inside ${BUDGET_S}s of its ${HOOK_TIMEOUT}s budget"
  elif [ "$status" -ne 0 ]; then
    no "envelope ($label)" "exited $status; a hook that fails must still exit 0"
  elif [ "$event" != "SessionStart" ]; then
    no "envelope ($label)" "emitted no valid SessionStart envelope"
  else
    ok "a valid SessionStart envelope, exit 0, inside the budget ($label)"
  fi
done

# 2. The number reaches the session.
body=$(ctx "$(hook "$TMPROOT/stale")")
[[ "$body" == *"Last session (22222222"* ]] \
  && ok "the most recent completed session is the one reported" \
  || no "last session" "did not name 22222222: $body"
[[ "$body" != *"44444444"* ]] \
  && ok "another worktree's session is not this one's last" \
  || no "wrong worktree" "named a session filed under another worktree: $body"
[[ "$body" == *"batch 2 tool calls per tool-bearing turn"* ]] \
  && ok "the batching factor is counted per REQUEST, so it can exceed 1.00" \
  || no "batch factor" "a response's two calls did not read as one batched turn: $body"
[[ "$body" == *"context p50 12k"* ]] \
  && ok "the context p50 is carried too, since the factor divides that" \
  || no "context p50" "no p50 in: $body"

# 3. The older warnings survive the new line.
[[ "$body" == *"Worktree "* || "$body" == *"MAIN CHECKOUT"* ]] \
  && ok "the worktree line survives the transcript read" \
  || no "worktree line" "the pre-existing output was lost: $body"

# 4. An over-budget transcript is refused by name.
big=$(ctx "$(hook "$TMPROOT/big")")
[[ "$big" == *"Not summarised above: 33333333"* ]] \
  && ok "a transcript over the budget is named, not silently dropped" \
  || no "silent skip" "the 200 MB transcript vanished without a word: $big"
[[ "$big" == *"session:report -- --session 33333333"* ]] \
  && ok "the refusal says how to get the number anyway" \
  || no "no remedy" "named the skip without the command that reads it: $big"
[[ "$big" != *"Last session"* ]] \
  && ok "nothing under the budget means no invented reading" \
  || no "invented reading" "reported a session when the only one was refused: $big"

# 5. No transcripts, from an empty root or a missing one, reach the agent as silence.
for r in "$TMPROOT/empty" "$TMPROOT/does-not-exist"; do
  e=$(ctx "$(hook "$r")")
  if [[ "$e" == *"Last session"* || "$e" == *"Not summarised"* ]]; then
    no "empty root ($(basename "$r"))" "invented a line with no transcripts to read: $e"
  elif [[ "$e" != *"Worktree "* && "$e" != *"MAIN CHECKOUT"* ]]; then
    no "empty root ($(basename "$r"))" "lost the rest of the output: $e"
  else
    ok "no transcripts is silence, not a failure and not a placeholder ($(basename "$r"))"
  fi
done

# 6. The harness's own session id is excluded when it offers one.
own=$(ctx "$(env CLAUDE_CODE_SESSION_ID=22222222-1111-2222-3333-444444444444 \
  SESSION_CONTEXT_TRANSCRIPT_ROOT="$TMPROOT/stale" timeout "$BUDGET_S" bash "$HOOK" 2>/dev/null)")
[[ "$own" == *"Last session (11111111"* ]] \
  && ok "a session that names its own id is not reported back to itself" \
  || no "self report" "expected the previous session, got: $own"

# 7a. How far a synthetic main checkout is behind its origin/main ref, read without fetching.
mkrepo() {
  local dir="$1" behind="$2"
  mkdir -p "$dir"
  git -C "$dir" init --quiet --initial-branch=main
  git -C "$dir" config user.email t@t.invalid
  git -C "$dir" config user.name t
  git -C "$dir" commit --quiet --allow-empty -m base
  local base
  base=$(git -C "$dir" rev-parse HEAD)
  local i
  for ((i = 0; i < behind; i++)); do
    git -C "$dir" commit --quiet --allow-empty -m "ahead $i"
  done
  git -C "$dir" update-ref refs/remotes/origin/main "$(git -C "$dir" rev-parse HEAD)"
  git -C "$dir" reset --hard --quiet "$base"
}

inrepo() {
  (cd "$1" && env -u CLAUDE_CODE_SESSION_ID SESSION_CONTEXT_TRANSCRIPT_ROOT="$TMPROOT/empty" \
    timeout "$BUDGET_S" bash "$HOOK" 2>/dev/null)
}

mkrepo "$TMPROOT/behind" 3
stale=$(ctx "$(inrepo "$TMPROOT/behind")")
[[ "$stale" == *"MAIN CHECKOUT"* ]] \
  && ok "the synthetic repo is recognised as a main checkout" \
  || no "stale fixture" "the fixture did not take the main-checkout branch: $stale"
[[ "$stale" == *"3 commit(s) BEHIND origin/main"* ]] \
  && ok "a stale main checkout is told HOW stale, not merely that it can be" \
  || no "staleness" "no distance in: $stale"
[[ "$stale" == *"AGENTS.md"* ]] \
  && ok "and told what that staleness is a distance BETWEEN" \
  || no "staleness consequence" "named a number with no consequence: $stale"

mkrepo "$TMPROOT/level" 0
level=$(ctx "$(inrepo "$TMPROOT/level")")
[[ "$level" == *"MAIN CHECKOUT"* ]] \
  && ok "a level main checkout still gets the shared-checkout warning" \
  || no "level fixture" "lost the pre-existing warning: $level"
[[ "$level" != *"BEHIND origin/main"* ]] \
  && ok "a level checkout says nothing — a line every session is one nobody reads" \
  || no "noise" "warned about staleness with none: $level"

# No origin/main ref at all is silence, not a zero or an error.
mkdir -p "$TMPROOT/noremote"
git -C "$TMPROOT/noremote" init --quiet --initial-branch=main
git -C "$TMPROOT/noremote" config user.email t@t.invalid
git -C "$TMPROOT/noremote" config user.name t
git -C "$TMPROOT/noremote" commit --quiet --allow-empty -m base
noremote=$(ctx "$(inrepo "$TMPROOT/noremote")")
[[ "$noremote" == *"MAIN CHECKOUT"* && "$noremote" != *"BEHIND origin/main"* ]] \
  && ok "no origin/main ref is silence, not a zero and not an error" \
  || no "no remote" "invented a reading with no ref to read: $noremote"

# Asserted on the source: the hook never fetches.
hooksrc=$(cat "$HOOK")
[[ "$hooksrc" != *"git fetch"* && "$hooksrc" != *"ls-remote"* ]] \
  && ok "the distance is read from the ref on disk — this hook never reaches the network" \
  || no "network" "the hook fetches; it is documented ADVISORY ONLY and has a 10s budget"

# 7b. Whether this copy of the hook is origin/main's, in a synthetic checkout with its own copy.
mkselfrepo() {
  local dir="$1" on_main="$2" here="$3"
  mkdir -p "$dir/scripts/dev"
  git -C "$dir" init --quiet --initial-branch=main
  git -C "$dir" config user.email t@t.invalid
  git -C "$dir" config user.name t
  printf '%s\n' "$on_main" > "$dir/scripts/dev/session-context.sh"
  git -C "$dir" add -A
  git -C "$dir" commit --quiet -m base
  git -C "$dir" update-ref refs/remotes/origin/main "$(git -C "$dir" rev-parse HEAD)"
  printf '%s\n' "$here" > "$dir/scripts/dev/session-context.sh"
}

mkselfrepo "$TMPROOT/selfstale" "the copy on origin/main" "an older copy of the hook"
selfstale=$(ctx "$(inrepo "$TMPROOT/selfstale")")
[[ "$selfstale" == *"scripts/dev/session-context.sh"*"is not the one on origin/main"* ]] \
  && ok "a checkout running a copy of the hook origin/main does not carry is told so" \
  || no "self staleness" "the hook did not notice it was not the current copy: $selfstale"
[[ "$selfstale" != *"BEHIND origin/main"* ]] \
  && ok "blob identity is a SEPARATE reading from commit distance — HEAD here is level" \
  || no "self staleness" "reported a commit distance where there is none: $selfstale"

mkselfrepo "$TMPROOT/selfcurrent" "the copy on origin/main" "the copy on origin/main"
selfcurrent=$(ctx "$(inrepo "$TMPROOT/selfcurrent")")
[[ "$selfcurrent" == *"MAIN CHECKOUT"* && "$selfcurrent" != *"is not the one on origin/main"* ]] \
  && ok "a copy identical to origin/main's says nothing — silence IS the current state" \
  || no "self current" "warned about a copy identical to origin/main's: $selfcurrent"

# With nothing to compare, both states are silence.
[[ "$stale" != *"is not the one on origin/main"* ]] \
  && ok "no copy of the script in the tree is nothing to compare, not a warning" \
  || no "nothing to compare" "warned with no local copy to compare: $stale"
[[ "$noremote" != *"is not the one on origin/main"* ]] \
  && ok "no origin/main ref is nothing to compare either" \
  || no "nothing to compare" "warned with no ref to compare against: $noremote"

# The blob on origin/main is hashed and compared, never run; asserted on code, comments stripped.
hookcode=$(grep -v '^[[:space:]]*#' "$HOOK")
[[ "$hookcode" != *"eval"* && "$hookcode" != *"bash <("* \
  && "$hookcode" != *"source <("* && "$hookcode" != *". <("* ]] \
  && ok "nothing read from a ref is executed — the blob is compared, never run" \
  || no "executes a ref" "the hook evaluates content it read from a ref"

# A worktree from the other runtime: the hook says why instead of exiting silently.
mkdir -p "$TMPROOT/foreign"
printf 'gitdir: C:/Users/someone/prequel/.git/worktrees/x\n' > "$TMPROOT/foreign/.git"
foreign=$(ctx "$(inrepo "$TMPROOT/foreign")")
[[ "$foreign" == *"C:/Users/someone/prequel/.git/worktrees/x"*"does not exist in this runtime"* ]] \
  && ok "a worktree from the other runtime is named at session start, not skipped silently" \
  || no "foreign runtime" "no line for an unresolvable gitdir: $foreign"

# A recent lint-staged backup on the stash stack is named; none says nothing.
mkrepo "$TMPROOT/stash" 0
printf 'x\n' > "$TMPROOT/stash/f"
git -C "$TMPROOT/stash" add f
git -C "$TMPROOT/stash" stash push --quiet -m 'lint-staged automatic backup'
stashed=$(ctx "$(inrepo "$TMPROOT/stash")")
[[ "$stashed" == *"1 lint-staged backup stash(es) from the last 7 days"* ]] \
  && ok "a recent orphaned lint-staged backup is named at session start" \
  || no "stash orphan" "no line for a fresh lint-staged backup: $stashed"
[[ "$level" != *"lint-staged backup"* ]] \
  && ok "a repo with no lint-staged backup says nothing about the stash" \
  || no "stash noise" "named a backup that does not exist: $level"

# 7c. Provisioning, hooks path and dev slots, reached through SESSION_CONTEXT_FIXTURE_ROOT.
SCFIX="$TMPROOT/sc-fix"
sc_fixture() {
  local dir="$1" provisioned="$2"
  mkdir -p "$dir/config"
  printf 'gitdir: %s\n' "$(git rev-parse --absolute-git-dir)" > "$dir/.git"
  cp "$ROOT/config/product-topology.json" "$dir/config/product-topology.json"
  if [ "$provisioned" = yes ]; then
    mkdir -p "$dir/node_modules" "$dir/packages/shared/dist" "$dir/.husky/_"
    touch "$dir/.husky/_/pre-commit"
    chmod +x "$dir/.husky/_/pre-commit"
  fi
}
sc_fixture "$SCFIX/unprovisioned" no
sc_fixture "$SCFIX/provisioned" yes
SCHOME="$TMPROOT/sc-home"
SCBARE="$TMPROOT/sc-bare-home"
SCBIN="$TMPROOT/sc-bin"
mkdir -p "$SCHOME/.config/prequel" "$SCBARE" "$SCBIN"

# The dev-slot holder needs a live pid in a worktree of a private seed repo, never the real one.
SCSEED="$TMPROOT/sc-seed"
SCWT="$TMPROOT/sc-wt"
mkdir -p "$SCSEED"
git -C "$SCSEED" init --quiet --initial-branch=main
git -C "$SCSEED" -c user.name=sc-pin -c user.email=sc-pin@example.invalid \
  commit --quiet --allow-empty -m seed
git -C "$SCSEED" worktree add -b sc-pin-holder "$SCWT" HEAD >/dev/null 2>&1
( cd "$SCWT" && exec sleep 30 ) &
SC_HOLDER_PID=$!
trap 'kill "$SC_HOLDER_PID" 2>/dev/null; rm -rf "$TMPROOT"' EXIT

# test_provisioning_unprovisioned (tagged worktree:init — the issue's Verify block)
out=$(hook "$TMPROOT/empty" SESSION_CONTEXT_FIXTURE_ROOT="$SCFIX/unprovisioned" HOME="$SCBARE")
status=$?
body=$(ctx "$out")
if [ "$status" -ne 0 ]; then
  no "provisioning unprovisioned" "exited $status; the hook's contract is exit 0 on every path"
elif [[ "$body" != *"NOT PROVISIONED — missing:"* || "$body" != *"node_modules"* ]]; then
  no "provisioning unprovisioned" "no NOT PROVISIONED warning with node_modules named: $body"
elif [[ "$body" == *"env.tpl"* || "$body" == *"op CLI"* ]]; then
  no "provisioning unprovisioned" "asked for a secrets manager prequel does not have: $body"
else
  ok "an unprovisioned fixture root is told what is missing, and the hook still exits 0"
fi

out=$(hook "$TMPROOT/empty" SESSION_CONTEXT_FIXTURE_ROOT="$SCFIX/provisioned" HOME="$SCBARE" PATH="$SCBIN:$PATH")
line=$(ctx "$out" | grep 'NOT PROVISIONED')
if [ -n "$line" ]; then
  no "provisioning no token file" "a machine with no token file was told it is not provisioned: $line"
else
  ok "a provisioned tree needs no token file: the agent broker holds the token"
fi

# test_provisioning_provisioned (tagged worktree:init)
out=$(hook "$TMPROOT/empty" SESSION_CONTEXT_FIXTURE_ROOT="$SCFIX/provisioned" HOME="$SCHOME" PATH="$SCBIN:$PATH")
status=$?
body=$(ctx "$out")
if [ "$status" -ne 0 ]; then
  no "provisioning provisioned" "exited $status; the hook's contract is exit 0 on every path"
elif [[ "$body" == *"NOT PROVISIONED"* ]]; then
  no "provisioning provisioned" "warned when all four targets were present: $body"
else
  ok "a fully provisioned fixture root gets no provisioning warning"
fi

# test_dev_slot_none (tagged: dev slot — an absence pin, green before the seam)
out=$(hook "$TMPROOT/empty" SESSION_CONTEXT_FIXTURE_ROOT="$SCFIX/unprovisioned" \
  SESSION_CONTEXT_FAKE_DEV_PORTS=)
status=$?
body=$(ctx "$out")
if [ "$status" -ne 0 ]; then
  no "dev slot none" "exited $status; the hook's contract is exit 0 on every path"
elif [[ "$body" == *"Dev ports held"* || "$body" == *"Dev stack running"* ]]; then
  no "dev slot none" "claimed a held slot with no socket to hold one: $body"
else
  ok "no fake dev-port record and no real one is silence about slots"
fi

held_port=$(jq -r '.ports.workers[0]' "$SCFIX/unprovisioned/config/product-topology.json")
out=$(cd "$SCSEED" && hook "$TMPROOT/empty" SESSION_CONTEXT_FIXTURE_ROOT="$SCFIX/unprovisioned" \
  SESSION_CONTEXT_FAKE_DEV_PORTS='LISTEN 0 128 0.0.0.0:'"$held_port"' 0.0.0.0:* users:(("node",pid='"$SC_HOLDER_PID"',fd=20))')
status=$?
body=$(ctx "$out")
if [ "$status" -ne 0 ]; then
  no "dev slot held" "exited $status; the hook's contract is exit 0 on every path"
elif [[ "$body" != *"Dev ports held by"* ]]; then
  no "dev slot held" "a fake ss record naming a dev port produced no holder warning: $body"
else
  ok "a held dev port is reported through the fake ss seam"
fi

# 7. The canary, planted across both fixture roots, including the one the hook never opens.
all="$body$big$own"
[[ "$all" != *"$SECRET"* ]] \
  && ok "no transcript content reaches the agent" \
  || no "canary" "content from a transcript appeared in what the hook handed over"

echo ""
echo "session-context: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] || exit 1
