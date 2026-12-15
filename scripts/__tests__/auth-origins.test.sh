#!/usr/bin/env bash
# Cases for scripts/oracles/check-auth-origins.mjs, which checks that every routed origin is
# trusted. Each case passes a synthetic manifest through `--manifest` and asserts the exit code.
# Family A mutates a fixture. Family B reruns this suite against a neutered oracle, which must
# go red: a suite that passes against a broken oracle tests nothing.
set -uo pipefail

# Captured before the cd: `$0` is relative when the suite is run by path.
SUITE="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(git rev-parse --show-toplevel)" || exit 1
ROOT="$PWD"
SUT="${AUTH_ORIGINS_SUT:-$ROOT/scripts/oracles/check-auth-origins.mjs}"
DIST="$ROOT/packages/product-manifest/dist/index.js"

if [ ! -f "$DIST" ]; then
  echo "The product-manifest dist is missing — build it first:"
  echo "  pnpm --filter @workers/product-manifest run build"
  exit 2
fi

TMPROOT=$(mktemp -d "${TMPDIR:-/tmp}/auth-origins-test.XXXXXX")
trap 'rm -rf "$TMPROOT"' EXIT
fail=0
n=0

# A manifest fixture. Stdin holds the `PRODUCTS` array and any `deriveAuthConfig` wrapper.
fixture() {
  local f="$TMPROOT/$1.mjs"
  {
    echo "import { deriveAuthConfig as real } from '${DIST}';"
    cat
  } >"$f"
  echo "$f"
}

# The auth block every synthetic product shares.
AUTH="auth: { realm: 'x', plugins: ['magicLink'], signIn: { mode: 'allowlist', ownerEmailEnvVar: 'X_OWNER_EMAILS' }, cookieStrategy: 'shared-domain', rpIdRule: 'base-domain' }"

# expect <name> <exit-code> <substring> <fixture-body...>, with the body on stdin.
expect() {
  local name="$1" want_rc="$2" want_out="$3"
  n=$((n + 1))
  local f out rc
  f=$(fixture "case$n")
  out=$(node "$SUT" --manifest "$f" 2>&1); rc=$?

  local bad=""
  [ "$rc" = "$want_rc" ] || bad="expected rc=$want_rc, got rc=$rc"
  if [ -n "$want_out" ] && ! grep -qF -- "$want_out" <<<"$out"; then
    bad="$bad${bad:+; }expected output containing '$want_out'"
  fi

  if [ -n "$bad" ]; then
    fail=$((fail + 1))
    echo "✗ $name"
    echo "    $bad"
    echo "    actual: $(head -4 <<<"$out" | tr '\n' ' ')"
  else
    echo "✓ $name"
  fi
}

echo "── the happy path ──"

expect "a wildcard product that opts in passes" 0 "auth origins OK" <<EOF
export const deriveAuthConfig = real;
export const PRODUCTS = [{
  id: 'tenanted', $AUTH,
  domains: {
    staging:    { apex: 'https://x-staging.dev', wildcard: '*.x-staging.dev', trustSubdomainOrigins: true, extraTrustedOrigins: [] },
    production: { apex: 'https://x.dev',         wildcard: '*.x.dev',         trustSubdomainOrigins: true, extraTrustedOrigins: [] },
  },
}];
EOF

expect "a product with no wildcard at all passes untouched" 0 "auth origins OK" <<EOF
export const deriveAuthConfig = real;
export const PRODUCTS = [{
  id: 'single', $AUTH,
  domains: {
    staging:    { apex: 'https://s.workers.dev', extraTrustedOrigins: [] },
    production: { apex: 'https://p.workers.dev', extraTrustedOrigins: [] },
  },
}];
EOF

echo "── A1 · the flag must be STATED, not inherited ──"

# The unstated flag is the inherited state this oracle rejects.
expect "a wildcard with no trustSubdomainOrigins fails" 1 "does not state trustSubdomainOrigins" <<EOF
export const deriveAuthConfig = real;
export const PRODUCTS = [{
  id: 'tenanted', $AUTH,
  domains: {
    staging:    { apex: 'https://x-staging.dev', wildcard: '*.x-staging.dev', extraTrustedOrigins: [] },
    production: { apex: 'https://x.dev',         wildcard: '*.x.dev',         extraTrustedOrigins: [] },
  },
}];
EOF

expect "…and it reports BOTH environments, not just the first" 1 "domains.production routes" <<EOF
export const deriveAuthConfig = real;
export const PRODUCTS = [{
  id: 'tenanted', $AUTH,
  domains: {
    staging:    { apex: 'https://x-staging.dev', wildcard: '*.x-staging.dev', extraTrustedOrigins: [] },
    production: { apex: 'https://x.dev',         wildcard: '*.x.dev',         extraTrustedOrigins: [] },
  },
}];
EOF

# An explicit `false` passes: it is a decision, not a gap to force into trusting subdomains.
expect "an explicit trustSubdomainOrigins: false passes" 0 "auth origins OK" <<EOF
export const deriveAuthConfig = real;
export const PRODUCTS = [{
  id: 'routed-not-trusted', $AUTH,
  domains: {
    staging:    { apex: 'https://x-staging.dev', wildcard: '*.x-staging.dev', trustSubdomainOrigins: false, extraTrustedOrigins: [] },
    production: { apex: 'https://x.dev',         wildcard: '*.x.dev',         trustSubdomainOrigins: false, extraTrustedOrigins: [] },
  },
}];
EOF

echo "── A2 · the flag must actually take effect, in both directions ──"

# Simulates a regression: derive.ts sets the flag, but the origin never lands.
expect "opt-in that the derivation ignores fails" 1 "does not contain 'https://*.x.dev'" <<EOF
export const deriveAuthConfig = (p, e) => ({
  ...real(p, e),
  trustedOrigins: real(p, e).trustedOrigins.filter((o) => !o.includes('*')),
});
export const PRODUCTS = [{
  id: 'tenanted', $AUTH,
  domains: {
    staging:    { apex: 'https://x-staging.dev', wildcard: '*.x-staging.dev', trustSubdomainOrigins: true, extraTrustedOrigins: [] },
    production: { apex: 'https://x.dev',         wildcard: '*.x.dev',         trustSubdomainOrigins: true, extraTrustedOrigins: [] },
  },
}];
EOF

# Opted out, yet trusted anyway through the back door.
expect "opt-out contradicted by extraTrustedOrigins fails" 1 "is trusted anyway" <<EOF
export const deriveAuthConfig = real;
export const PRODUCTS = [{
  id: 'contradictory', $AUTH,
  domains: {
    staging:    { apex: 'https://x-staging.dev', wildcard: '*.x-staging.dev', trustSubdomainOrigins: false, extraTrustedOrigins: ['https://*.x-staging.dev'] },
    production: { apex: 'https://x.dev',         wildcard: '*.x.dev',         trustSubdomainOrigins: false, extraTrustedOrigins: [] },
  },
}];
EOF

echo "── A3 · a wildcard must be in ORIGIN form, so the scheme is pinned ──"

expect "a bare-host wildcard fails" 1 "bare-host wildcard" <<EOF
export const deriveAuthConfig = real;
export const PRODUCTS = [{
  id: 'barehost', $AUTH,
  domains: {
    staging:    { apex: 'https://x-staging.dev', extraTrustedOrigins: ['*.x-staging.dev'] },
    production: { apex: 'https://x.dev',         extraTrustedOrigins: [] },
  },
}];
EOF

expect "…and the fix it names is the origin form" 1 "Write it in origin form: 'https://*.x-staging.dev'" <<EOF
export const deriveAuthConfig = real;
export const PRODUCTS = [{
  id: 'barehost', $AUTH,
  domains: {
    staging:    { apex: 'https://x-staging.dev', extraTrustedOrigins: ['*.x-staging.dev'] },
    production: { apex: 'https://x.dev',         extraTrustedOrigins: [] },
  },
}];
EOF

expect "an origin-form wildcard does NOT trip A3" 0 "auth origins OK" <<EOF
export const deriveAuthConfig = real;
export const PRODUCTS = [{
  id: 'originform', $AUTH,
  domains: {
    staging:    { apex: 'https://x-staging.dev', wildcard: '*.x-staging.dev', trustSubdomainOrigins: true, extraTrustedOrigins: [] },
    production: { apex: 'https://x.dev',         wildcard: '*.x.dev',         trustSubdomainOrigins: true, extraTrustedOrigins: [] },
  },
}];
EOF

echo "── anti-vacuity · every assertion is over a loop ──"

expect "an empty product list is INERT, not clean" 2 "this check is inert" <<'EOF'
export const deriveAuthConfig = real;
export const PRODUCTS = [];
EOF

expect "a renamed domains shape is INERT, not clean" 2 "this check is inert" <<EOF
export const deriveAuthConfig = real;
export const PRODUCTS = [{ id: 'x', $AUTH, environments: { staging: { apex: 'https://x.dev', extraTrustedOrigins: [] } } }];
EOF

expect "a manifest with no deriveAuthConfig export is INERT" 2 "exports no deriveAuthConfig" <<'EOF'
export const PRODUCTS = [{ id: 'x', domains: { staging: { apex: 'https://x.dev', extraTrustedOrigins: [] } } }];
EOF

echo "── the real manifest, and usage ──"

n=$((n + 1))
if node "$SUT" >/dev/null 2>&1; then
  echo "✓ the committed manifest passes"
else
  fail=$((fail + 1)); echo "✗ the committed manifest passes"
fi

n=$((n + 1))
out=$(node "$SUT" --json 2>&1); rc=$?
if [ "$rc" = 0 ] && node -e 'JSON.parse(require("fs").readFileSync(0,"utf8"))' <<<"$out" 2>/dev/null; then
  echo "✓ --json emits parseable JSON"
else
  fail=$((fail + 1)); echo "✗ --json emits parseable JSON (rc=$rc)"
fi

n=$((n + 1))
node "$SUT" --manifest=/nope >/dev/null 2>&1
[ $? -eq 2 ] && echo "✓ --manifest=x is rejected rather than silently ignored" ||
  { fail=$((fail + 1)); echo "✗ --manifest=x is rejected rather than silently ignored"; }

n=$((n + 1))
node "$SUT" --wat >/dev/null 2>&1
[ $? -eq 2 ] && echo "✓ an unknown argument exits 2" ||
  { fail=$((fail + 1)); echo "✗ an unknown argument exits 2"; }

n=$((n + 1))
node "$SUT" --manifest /definitely/not/here.mjs >/dev/null 2>&1
[ $? -eq 2 ] && echo "✓ an unloadable manifest exits 2" ||
  { fail=$((fail + 1)); echo "✗ an unloadable manifest exits 2"; }

# Family B: neuter A1 in a copy of the oracle and expect this suite to go red.
# `MUTANT=1` stops the recursion.
if [ "${MUTANT:-0}" != "1" ]; then
  echo ""
  echo "── family B · does this suite actually kill a broken oracle? ──"
  n=$((n + 1))
  MUT="$TMPROOT/mutant.mjs"
  # Make A1 unreachable: the "is the flag stated?" branch never fires.
  sed "s/if (typeof domain.trustSubdomainOrigins !== 'boolean') {/if (false) {/" \
    "$SUT" >"$MUT"
  if ! grep -q 'if (false) {' "$MUT"; then
    fail=$((fail + 1))
    echo "✗ the A1 mutation did not apply — this family proves nothing"
  elif MUTANT=1 AUTH_ORIGINS_SUT="$MUT" bash "$SUITE" >/dev/null 2>&1; then
    fail=$((fail + 1))
    echo "✗ the suite PASSES against an oracle with A1 removed"
  else
    echo "✓ removing A1 makes this suite fail"
  fi
fi

echo ""
if [ "$fail" -gt 0 ]; then
  echo "❌ $fail of $n case(s) failed"
  exit 1
fi
echo "✅ all $n cases passed"
