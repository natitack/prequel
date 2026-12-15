#!/usr/bin/env bash
# Tests for scripts/reports/session-report.mjs — the agent-session cost report.
#
#
#
# The report reads transcripts, so its contract is sizes and names, never values.
# Case 5 plants a canary in tool arguments and results and requires every output mode to omit it.
#
# Mixed 1-, 3- and 0-call turns tell tool turns from assistant turns; uniform fixtures cannot.
set -uo pipefail

# Matches use `[[ ... ]]`, not `grep -q`: under pipefail, a `SIGPIPE` turns a match into status 141.

cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/session-report-test.XXXXXX")
trap 'rm -rf "$TMPROOT"' EXIT

PASS=0
FAIL=0
ok() { echo "ok   [$1]"; PASS=$((PASS + 1)); }
no() { echo "NOT OK [$1] — $2"; FAIL=$((FAIL + 1)); }

# The canary, planted in a tool_use `input` and a tool_result `content`, the agent's own words.
SECRET='CANARY-9d41f2-DO-NOT-ECHO'

FIX="$TMPROOT/projects"
mkdir -p "$FIX/-some-project"
cat > "$FIX/-some-project/0f0f0f0f-1111-2222-3333-444444444444.jsonl" <<FIXTURE
{"type":"assistant","timestamp":"2026-08-01T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":10,"cache_creation_input_tokens":100,"cache_read_input_tokens":1000,"output_tokens":50},"content":[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"echo $SECRET"}}]}}
{"type":"user","timestamp":"2026-08-01T10:00:01Z","message":{"content":[{"type":"tool_result","tool_use_id":"t1","content":"$SECRET"}]}}
{"type":"assistant","timestamp":"2026-08-01T10:00:02Z","message":{"model":"claude-opus-5","usage":{"input_tokens":10,"cache_creation_input_tokens":0,"cache_read_input_tokens":2000,"output_tokens":50},"content":[{"type":"tool_use","id":"t2","name":"Bash","input":{"command":"ls"}},{"type":"tool_use","id":"t3","name":"Read","input":{"file_path":"/x"}},{"type":"tool_use","id":"t4","name":"Grep","input":{"pattern":"y"}}]}}
{"type":"user","timestamp":"2026-08-01T10:00:03Z","message":{"content":[{"type":"tool_result","tool_use_id":"t2","content":[{"type":"text","text":"abcde"}]}]}}
{"type":"assistant","timestamp":"2026-08-01T10:00:04Z","message":{"model":"claude-opus-5","usage":{"input_tokens":10,"cache_creation_input_tokens":0,"cache_read_input_tokens":3000,"output_tokens":50},"content":[{"type":"text","text":"$SECRET"}]}}
{ this line is not json and must be skipped rather than fatal
FIXTURE

mkdir -p "$FIX/-other-project"
cat > "$FIX/-other-project/aaaaaaaa-5555-6666-7777-888888888888.jsonl" <<'FIXTURE2'
{"type":"assistant","timestamp":"2026-08-02T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":1,"cache_creation_input_tokens":0,"cache_read_input_tokens":5,"output_tokens":1},"content":[{"type":"tool_use","id":"u1","name":"Bash","input":{"command":"ls"}}]}}
FIXTURE2

run() { node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX" "$@" 2>&1; }

# A missing root is a report, not a failure: a non-zero exit would invite wiring it into a gate.
out=$(node "$ROOT/scripts/reports/session-report.mjs" --root "$TMPROOT/nope" 2>&1); status=$?
if [ "$status" -ne 0 ]; then
  no "missing root exits 0" "exited $status"
elif [[ "$out" != *"no transcript directory"* ]]; then
  no "missing root explains itself" "said: $(printf '%s' "$out" | head -1)"
else
  ok "a machine with no transcripts gets an explanation and exit 0"
fi

json=$(run --session 0f0f0f0f --json)
check_json() {
  local expr="$1" want="$2" what="$3" got
  got=$(printf '%s' "${BLOB:-$json}" | node -e "
    let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
      const j=JSON.parse(s); const v=($expr); console.log(String(v));
    });")
  if [ "$got" = "$want" ]; then ok "$what"; else no "$what" "expected $want, got $got"; fi
}
check_json 'j.sessions[0].calls' 3 "counts every usage-bearing call"
check_json 'j.sessions[0].tokens.cacheRead' 6000 "sums cache-read across calls"
check_json 'j.sessions[0].tokens.output' 150 "sums output across calls"
check_json 'j.sessions[0].context.p50' 2010 "p50 context is input+cacheWrite+cacheRead, not cacheRead alone"
check_json 'j.sessions[0].context.max' 3010 "max context is the largest single call"

# 4 tool calls over 2 tool-bearing turns = 2.00; dividing by assistant turns would give 1.33.
check_json 'j.sessions[0].toolCalls' 4 "counts tool calls, not tool-bearing turns"
check_json 'j.sessions[0].turns.withTool' 2 "counts tool-bearing turns"
check_json 'j.sessions[0].turns.noTool' 1 "counts turns that ran nothing"
check_json 'j.sessions[0].batchFactor' 2 "batch factor is calls per TOOL-BEARING turn"
check_json 'j.sessions[0].turns.batched' 1 "counts turns that carried more than one call"

check_json 'j.sessions[0].estimatedUsd.toFixed(4)' 0.0226 "prices at the documented default rates"
zero=$(run --session 0f0f0f0f --json --rates 0,0,0,0)
got=$(printf '%s' "$zero" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).totals.estimatedUsd));")
[ "$got" = "0" ] && ok "--rates 0,0,0,0 gives a token-only report" \
  || no "--rates override" "expected 0, got $got"

for mode in "" "--json"; do
  # shellcheck disable=SC2086
  out=$(run $mode)
  if [[ "$out" == *"$SECRET"* ]]; then
    no "no transcript content leaks (${mode:-table})" "the canary appeared in the output"
  else
    ok "no transcript content leaks (${mode:-table})"
  fi
done
json_all=$(run --json)
[[ "$json_all" == *'"Bash"'* && "$json_all" == *'"Grep"'* ]] \
  && ok "tool NAMES are reported — the canary rule is not blanking everything" \
  || no "tool names" "no tool name reached the report"
check_json 'j.sessions[0].toolResultBytes' "$(( ${#SECRET} + 5 ))" \
  "measures result bytes, string and structured alike"

# A live session is appended to while this runs, so a torn final line is normal.
[[ "$json" == *'"calls": 3'* ]] \
  && ok "a torn JSONL line is skipped rather than fatal" \
  || no "torn line" "the fixture's unparseable trailing line changed the count"

both=$(run --json)
n=$(printf '%s' "$both" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).sessions.length));")
[ "$n" = "2" ] && ok "reads every project under the root" || no "root walk" "found $n sessions, expected 2"
first=$(printf '%s' "$both" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).sessions[0].session.slice(0,8)));")
[ "$first" = "0f0f0f0f" ] && ok "sessions are ordered dearest first" || no "ordering" "led with $first"

#
# One API response is written as several records, and a replay repeats them: a per-record count
# would read 1.00 for any work.
#
#
#
#
# A record with no id counts once, so an unknown shape never collapses a session.
FIX2="$TMPROOT/split"
mkdir -p "$FIX2/-split-project"
cat > "$FIX2/-split-project/bbbbbbbb-1111-2222-3333-444444444444.jsonl" <<'FIXTURE3'
{"type":"assistant","uuid":"r1a","requestId":"req_AAA","timestamp":"2026-08-03T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":7,"cache_creation_input_tokens":0,"cache_read_input_tokens":700,"output_tokens":11},"content":[{"type":"thinking","thinking":"planning"}]}}
{"type":"assistant","uuid":"r1b","requestId":"req_AAA","timestamp":"2026-08-03T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":7,"cache_creation_input_tokens":0,"cache_read_input_tokens":700,"output_tokens":11},"content":[{"type":"tool_use","id":"b1","name":"Bash","input":{"command":"ls"}}]}}
{"type":"assistant","uuid":"r1c","requestId":"req_AAA","timestamp":"2026-08-03T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":7,"cache_creation_input_tokens":0,"cache_read_input_tokens":700,"output_tokens":11},"content":[{"type":"tool_use","id":"b2","name":"Read","input":{"file_path":"/y"}}]}}
{"type":"user","uuid":"r2","timestamp":"2026-08-03T10:00:01Z","message":{"content":[{"type":"tool_result","tool_use_id":"b1","content":"12345"}]}}
{"type":"assistant","uuid":"r3","timestamp":"2026-08-03T10:00:02Z","message":{"model":"claude-opus-5","usage":{"input_tokens":1,"cache_creation_input_tokens":0,"cache_read_input_tokens":100,"output_tokens":1},"content":[{"type":"text","text":"no tool here"}]}}
{"type":"assistant","uuid":"r4","timestamp":"2026-08-03T10:00:03Z","message":{"model":"claude-opus-5","usage":{"input_tokens":1,"cache_creation_input_tokens":0,"cache_read_input_tokens":100,"output_tokens":1},"content":[{"type":"text","text":"nor here"}]}}
{"type":"assistant","uuid":"r1a","requestId":"req_AAA","timestamp":"2026-08-03T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":7,"cache_creation_input_tokens":0,"cache_read_input_tokens":700,"output_tokens":11},"content":[{"type":"thinking","thinking":"planning"}]}}
{"type":"assistant","uuid":"r1b","requestId":"req_AAA","timestamp":"2026-08-03T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":7,"cache_creation_input_tokens":0,"cache_read_input_tokens":700,"output_tokens":11},"content":[{"type":"tool_use","id":"b1","name":"Bash","input":{"command":"ls"}}]}}
{"type":"assistant","uuid":"r1c","requestId":"req_AAA","timestamp":"2026-08-03T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":7,"cache_creation_input_tokens":0,"cache_read_input_tokens":700,"output_tokens":11},"content":[{"type":"tool_use","id":"b2","name":"Read","input":{"file_path":"/y"}}]}}
{"type":"user","uuid":"r2","timestamp":"2026-08-03T10:00:01Z","message":{"content":[{"type":"tool_result","tool_use_id":"b1","content":"12345"}]}}
FIXTURE3

json2=$(node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX2" --json 2>&1)
BLOB="$json2"

# `req_AAA` spans three records; `r3` and `r4` carry usage and no `requestId`, so each counts once.
check_json 'j.sessions[0].calls' 3 "one request split over three records is ONE call"
check_json 'j.sessions[0].records' 8 "the record count is still reported, so the collapse is visible"
check_json 'j.sessions[0].tokens.cacheRead' 900 "a repeated usage object is not re-added"
check_json 'j.sessions[0].tokens.output' 13 "output is per request, not per record"
check_json 'j.sessions[0].context.p50' 101 "the context population is one entry per request"
check_json 'j.sessions[0].context.max' 707 "max context survives deduplication unchanged"

# Two tool_use blocks of one response are one batched turn; read per record, this would be 1.00.
check_json 'j.sessions[0].toolCalls' 2 "a replayed tool_use record is not a second call"
check_json 'j.sessions[0].turns.withTool' 1 "a response's tool calls are ONE tool-bearing turn"
check_json 'j.sessions[0].batchFactor' 2 "batch is calls per REQUEST, so it can exceed 1.00"
check_json 'j.sessions[0].turns.batched' 1 "a response carrying two calls counts as batched"
check_json 'j.sessions[0].turns.noTool' 2 "only requests that ran nothing count as no-tool"
check_json 'j.sessions[0].turns.assistant' 3 "an id-less record is its own turn, not merged with the rest"
check_json 'j.sessions[0].toolResultBytes' 5 "a replayed tool_result is measured once"

[[ "$json2" != *"req_AAA"* && "$json2" != *'"r1b"'* ]] \
  && ok "the request and record ids are read and never printed" \
  || no "id leak" "an identifier the report deduplicates on reached its output"
BLOB=""

#
#
#
# Every default keeps today's behaviour, and every exclusion is reported in `skipped`: a bounded
# report that silently omits the big session is the same defect as an unbounded one.
FIX3="$TMPROOT/select"
SEL="$FIX3/-select-project"
mkdir -p "$SEL"

cat > "$SEL/cccccccc-1111-2222-3333-444444444444.jsonl" <<'FIXTURE4'
{"type":"assistant","uuid":"c1","requestId":"req_C","timestamp":"2026-01-01T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":1,"cache_creation_input_tokens":0,"cache_read_input_tokens":9,"output_tokens":1},"content":[{"type":"tool_use","id":"c1a","name":"Bash","input":{"command":"ls"}},{"type":"tool_use","id":"c1b","name":"Read","input":{"file_path":"/z"}}]}}
FIXTURE4

cat > "$SEL/dddddddd-1111-2222-3333-444444444444.jsonl" <<'FIXTURE5'
{"type":"assistant","uuid":"d1","requestId":"req_D","timestamp":"2026-01-03T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":1,"cache_creation_input_tokens":0,"cache_read_input_tokens":5,"output_tokens":1},"content":[{"type":"tool_use","id":"d1a","name":"Bash","input":{"command":"ls"}}]}}
FIXTURE5

# Over budget with the canary: never opening it proves the bound applies before the read.
{
  printf '{"type":"assistant","uuid":"e1","requestId":"req_E","timestamp":"2026-01-02T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":1,"cache_creation_input_tokens":0,"cache_read_input_tokens":7,"output_tokens":1},"content":[{"type":"text","text":"%s' "$SECRET"
  head -c 3000 /dev/zero | tr '\0' 'x'
  printf '"}]}}\n'
} > "$SEL/eeeeeeee-1111-2222-3333-444444444444.jsonl"

touch -d '2026-01-01T00:00:00Z' "$SEL/cccccccc-1111-2222-3333-444444444444.jsonl"
touch -d '2026-01-02T00:00:00Z' "$SEL/eeeeeeee-1111-2222-3333-444444444444.jsonl"
touch "$SEL/dddddddd-1111-2222-3333-444444444444.jsonl"

BIG_BYTES=$(wc -c < "$SEL/eeeeeeee-1111-2222-3333-444444444444.jsonl")

sel() { node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX3" "$@" 2>&1; }

BLOB=$(sel --json)
check_json 'j.sessions.length' 3 "with no bounds, every transcript under the root is still read"
check_json 'j.skipped.length' 0 "the skipped list is always present, so a consumer can rely on it"
BLOB=$(sel --json --limit 1)
check_json 'j.sessions[0].session.slice(0,8)' dddddddd "--limit 1 alone still takes the newest, live or not"

BLOB=$(sel --json --limit 1 --stale-secs 60)
check_json 'j.sessions.length' 1 "--stale-secs still yields a session"
check_json 'j.sessions[0].session.slice(0,8)' eeeeeeee "--stale-secs skips the transcript still being written"
check_json 'j.skipped.filter((x)=>x.why==="live").length' 1 "the live transcript is reported as skipped, not dropped in silence"
check_json 'j.skipped.find((x)=>x.why==="live").session.slice(0,8)' dddddddd "the skip names which session it was"

BLOB=$(sel --json --limit 1 --stale-secs 60 --max-bytes 2000)
check_json 'j.sessions[0].session.slice(0,8)' cccccccc "--max-bytes falls through to the next transcript under budget"
check_json 'j.skipped.filter((x)=>x.why==="too-large").length' 1 "the over-budget transcript is reported as skipped"
check_json 'j.skipped.find((x)=>x.why==="too-large").bytes' "$BIG_BYTES" "the skip carries the true size, so the reader can judge the budget"
check_json 'j.sessions[0].batchFactor' 2 "the session it does read is measured normally"

BLOB=$(sel --json --stale-secs 60 --max-bytes 2000)
check_json 'j.sessions.length' 1 "an over-budget transcript is not read, with nothing else capping the list"
check_json 'j.sessions.filter((x)=>x.session.startsWith("eeeeeeee")).length' 0 "the over-budget session is absent by name, not by arithmetic"

BLOB=$(sel --json --stale-secs 60 --max-bytes 2000 --exclude cccccccc)
check_json 'j.sessions.length' 0 "--exclude drops the session whose id it names"
check_json 'j.skipped.filter((x)=>x.why==="excluded").length' 1 "an excluded session is reported too"

# The table mode reports the skip too: a skip visible only in `--json` goes unseen by hand runs.
table=$(sel --limit 1 --stale-secs 60 --max-bytes 2000)
[[ "$table" == *"skipped"* && "$table" == *"eeeeeeee"* ]] \
  && ok "the table mode names what it skipped and why" \
  || no "silent skip" "the human-readable report omitted the transcripts it did not read"

# The over-budget transcript holds the canary, so this fails if a bound applies after the read.
bounded=$(sel --json --stale-secs 60 --max-bytes 2000)
[[ "$bounded$table" != *"$SECRET"* ]] \
  && ok "a skipped transcript's content never reaches the output" \
  || no "canary (bounded selection)" "content from a transcript the report declined to read appeared anyway"
BLOB=""

#
# `--days` once tested only the file mtime, which bookkeeping records move. The window is applied
# per record, against the timestamp the record carries.
#
#
FIX6="$TMPROOT/days"
mkdir -p "$FIX6/-days-project"

NOW_TS=$(date -u +%Y-%m-%dT%H:%M:%SZ)
RECENT_TS=$(date -u -d '-1 hour' +%Y-%m-%dT%H:%M:%SZ)
OLD_TS=$(date -u -d '-60 days' +%Y-%m-%dT%H:%M:%SZ)

cat > "$FIX6/-days-project/ffffffff-1111-2222-3333-444444444444.jsonl" <<FIXTURE6
{"type":"assistant","uuid":"g1","requestId":"req_G","timestamp":"$OLD_TS","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":9,"output_tokens":0},"content":[{"type":"tool_use","id":"g1a","name":"Bash","input":{"command":"ls"}}]}}
{"type":"queue-operation","timestamp":"$NOW_TS"}
FIXTURE6

cat > "$FIX6/-days-project/99999999-1111-2222-3333-444444444444.jsonl" <<FIXTURE7
{"type":"assistant","uuid":"h1","requestId":"req_H","timestamp":"$OLD_TS","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":1000,"output_tokens":0},"content":[{"type":"tool_use","id":"h1a","name":"Bash","input":{"command":"ls"}}]}}
{"type":"assistant","uuid":"h2","requestId":"req_I","timestamp":"$RECENT_TS","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":7,"output_tokens":0},"content":[{"type":"tool_use","id":"h2a","name":"Read","input":{"file_path":"/q"}}]}}
FIXTURE7

day() { node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX6" "$@" 2>&1; }

BLOB=$(day --json)
check_json 'j.sessions.length' 2 "with no --days, every transcript is still read whole"
BLOB=$(day --json --session ffffffff)
check_json 'j.sessions[0].calls' 1 "an old session is read whole when no window is asked for"
check_json 'j.sessions[0].last' "$OLD_TS" "last is the last API CALL, not the last record"
check_json 'j.sessions[0].first' "$OLD_TS" "first is the first API CALL"

BLOB=$(day --json --days 7)
check_json 'j.sessions.length' 1 "--days drops a session whose calls all predate the window, mtime notwithstanding"
check_json 'j.sessions[0].session.slice(0,8)' 99999999 "the surviving session is the one with a call inside the window"
check_json 'j.sessions[0].calls' 1 "a straddling session reports only the calls inside the window"
check_json 'j.sessions[0].tokens.cacheRead' 7 "out-of-window tokens are not summed into a windowed total"
check_json 'j.sessions[0].first' "$RECENT_TS" "first is clipped to the window"
check_json 'j.sessions[0].toolCalls' 1 "out-of-window turns are not counted either"
check_json 'j.totals.calls' 1 "the grand total is the windowed total"
BLOB=""

# A window with no calls must say so, rather than print a total built from calls outside it.
empty=$(day --days 7 --session ffffffff)
if [[ "$empty" == *"no sessions"* && "$empty" == *"7 days"* ]]; then
  ok "a window with no calls in it reports nothing rather than a figure from outside it"
else
  no "window tripwire" "printed: $(printf '%s' "$empty" | head -2 | tr '\n' ' ')"
fi

#
# `--limit` now reports what it refuses, so the grand total never covers an unstated subset.
BLOB=$(sel --json --limit 1)
check_json 'j.sessions.length' 1 "--limit still bounds what is read"
check_json 'j.skipped.filter((x)=>x.why==="over-limit").length' 2 "every transcript --limit drops is reported"
check_json 'j.skipped.filter((x)=>x.why==="over-limit").every((x)=>typeof x.session==="string")' true \
  "an over-limit skip names its session, like every other skip"
BLOB=""
limited=$(sel --limit 1)
if [[ "$limited" == *"skipped"* ]]; then
  ok "the table mode names what --limit dropped"
else
  no "silent limit" "the human-readable report omitted what the default bound refused"
fi

#
# Subagent transcripts were never opened, so `sidechainCalls` read 0.
#
# Session-scoped dedup also stops a resumed transcript from counting its ancestor's records twice.
FIX7="$TMPROOT/sub"
SUBDIR="$FIX7/-sub-project/kkkkkkkk-1111-2222-3333-444444444444/subagents"
mkdir -p "$SUBDIR"
cat > "$FIX7/-sub-project/kkkkkkkk-1111-2222-3333-444444444444.jsonl" <<'FIXTURE8'
{"type":"assistant","uuid":"k1","requestId":"req_K1","timestamp":"2026-08-05T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":100,"output_tokens":0},"content":[{"type":"tool_use","id":"k1a","name":"Agent","input":{"prompt":"go"}}]}}
{"type":"assistant","uuid":"k2","requestId":"req_K2","timestamp":"2026-08-05T10:05:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":200,"output_tokens":0},"content":[{"type":"text","text":"done"}]}}
FIXTURE8
cat > "$SUBDIR/agent-aaaa1111.jsonl" <<FIXTURE9
{"type":"assistant","uuid":"s1","requestId":"req_S1","isSidechain":true,"timestamp":"2026-08-05T10:01:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":5,"output_tokens":0},"content":[{"type":"tool_use","id":"s1a","name":"Grep","input":{"pattern":"$SECRET"}},{"type":"tool_use","id":"s1b","name":"Read","input":{"file_path":"/w"}}]}}
{"type":"assistant","uuid":"k1","requestId":"req_K1","isSidechain":true,"timestamp":"2026-08-05T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":100,"output_tokens":0},"content":[{"type":"tool_use","id":"k1a","name":"Agent","input":{"prompt":"go"}}]}}
FIXTURE9

sub() { node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX7" "$@" 2>&1; }
BLOB=$(sub --json)
check_json 'j.sessions.length' 1 "a subagent transcript is attributed to its parent, not counted as a session"
check_json 'j.sessions[0].calls' 3 "the parent's calls and its subagents' are one total"
check_json 'j.sessions[0].tokens.cacheRead' 305 "a subagent's tokens are summed into the session"
check_json 'j.sessions[0].sidechainCalls' 1 "subagent calls are reported separately, so the split stays visible"
check_json 'j.sessions[0].toolCalls' 3 "a subagent's tool calls reach the batch factor"
check_json 'j.sessions[0].topTools.filter((t)=>t[0]==="Grep").length' 1 "a tool only a subagent ran is named"
BLOB=""
subout=$(sub --json)
if [[ "$subout" != *"$SECRET"* ]]; then
  ok "a subagent transcript's content does not leak either"
else
  no "canary (subagents)" "content from a subagent transcript reached the output"
fi

#
# `18.75` is the five-minute cache-write rate; the one-hour tier is 2x base and priced separately.
#
# `message.model` must reach the price, or a Sonnet or Haiku call is priced as Opus.
FIX8="$TMPROOT/tiers"
mkdir -p "$FIX8/-tier-project"
cat > "$FIX8/-tier-project/11111111-aaaa-bbbb-cccc-dddddddddddd.jsonl" <<'FIXTURE10'
{"type":"assistant","uuid":"t1","requestId":"req_T1","timestamp":"2026-08-06T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":1000,"cache_read_input_tokens":0,"output_tokens":0,"cache_creation":{"ephemeral_1h_input_tokens":1000,"ephemeral_5m_input_tokens":0}},"content":[{"type":"text","text":"x"}]}}
FIXTURE10
FIX8B="$TMPROOT/tiers5m"
mkdir -p "$FIX8B/-tier-project"
cat > "$FIX8B/-tier-project/22222222-aaaa-bbbb-cccc-dddddddddddd.jsonl" <<'FIXTURE11'
{"type":"assistant","uuid":"t2","requestId":"req_T2","timestamp":"2026-08-06T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":1000,"cache_read_input_tokens":0,"output_tokens":0,"cache_creation":{"ephemeral_1h_input_tokens":0,"ephemeral_5m_input_tokens":1000}},"content":[{"type":"text","text":"x"}]}}
FIXTURE11

BLOB=$(node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX8" --json 2>&1)
check_json 'j.sessions[0].estimatedUsd.toFixed(5)' 0.03000 "a one-hour cache write is priced at the one-hour tier"
BLOB=$(node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX8B" --json 2>&1)
check_json 'j.sessions[0].estimatedUsd.toFixed(5)' 0.01875 "a five-minute cache write is priced where it always was"
BLOB=""

FIX9="$TMPROOT/models"
mkdir -p "$FIX9/-model-project"
cat > "$FIX9/-model-project/33333333-aaaa-bbbb-cccc-dddddddddddd.jsonl" <<'FIXTURE12'
{"type":"assistant","uuid":"m1","requestId":"req_M1","timestamp":"2026-08-07T10:00:00Z","message":{"model":"claude-opus-5","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":1000000,"output_tokens":0},"content":[{"type":"text","text":"x"}]}}
{"type":"assistant","uuid":"m2","requestId":"req_M2","timestamp":"2026-08-07T10:01:00Z","message":{"model":"claude-haiku-4-5-20251001","usage":{"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":1000000,"output_tokens":0},"content":[{"type":"text","text":"x"}]}}
FIXTURE12
BLOB=$(node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX9" --json 2>&1)
check_json 'j.sessions[0].estimatedUsd.toFixed(4)' 3.0000 "with one card, every model is priced by it"
BLOB=$(node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX9" --json --model-rates 'haiku=1,1.25,0.1,5' 2>&1)
check_json 'j.sessions[0].estimatedUsd.toFixed(4)' 1.6000 "--model-rates prices a named model by its own card"
BLOB=""

BLOB=$(node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX9" --json --long-context-mult 2 2>&1)
check_json 'j.sessions[0].estimatedUsd.toFixed(4)' 3.0000 "--long-context-mult is ignored: the figure equals the run without the flag"
BLOB=$(node "$ROOT/scripts/reports/session-report.mjs" --root "$FIX8" --json --long-context-mult 2 2>&1)
check_json 'j.sessions[0].estimatedUsd.toFixed(5)' 0.03000 "a call under the boundary is not touched by the multiplier"
BLOB=""

#
# A malformed flag such as `--rates 15,18.75` must fail loudly, not print `$NaN`.
for bad in "--rates 15,18.75" "--rates a,b,c,d" "--limit 0" "--limit -2" "--days -3"; do
  # shellcheck disable=SC2086
  out=$(run $bad); status=$?
  if [ "$status" -eq 0 ]; then
    no "a malformed flag is refused ($bad)" "exited 0"
  elif [[ "$out" == *NaN* ]]; then
    no "a malformed flag is refused ($bad)" "printed NaN"
  else
    ok "a malformed flag is refused ($bad)"
  fi
done

# `big()` rounded small numbers to `0k`, indistinguishable from none.
small=$(run --session aaaaaaaa)
if [[ "$small" != *"0k"* ]]; then
  ok "a sub-thousand figure renders as itself, not as 0k"
else
  no "0k" "a small session's row is indistinguishable from an empty one"
fi

echo ""
echo "session-report: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] || exit 1
