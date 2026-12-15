#!/bin/bash
# Checks production npm dependencies for high/critical advisories; dev tools do not ship.
# Exit 1 on a finding. An unreachable registry, after 3 tries, is a soft skip and exits 0.

set -euo pipefail

BACKOFF_S="${AUDIT_BACKOFF_S:-2}"
STATUS=0

attempt_audit() {
  local json
  json=$(pnpm audit --audit-level=high --prod --json 2>/dev/null || true)
  if [ -z "$json" ]; then
    return 1
  fi
  echo "$json" | node -e "
    try {
      const data = JSON.parse(require('fs').readFileSync('/dev/stdin', 'utf8'));
      const v = data.metadata?.vulnerabilities || {};
      const high = (v.high || 0) + (v.critical || 0);
      console.log(high);
    } catch (_e) {
      process.exit(2);
    }
  " 2>/dev/null
}

HIGH=""
for try in 1 2 3; do
  if attempt_result=$(attempt_audit); then
    HIGH="$attempt_result"
    break
  fi
  if [ "$try" -lt 3 ]; then
    backoff=$((try * BACKOFF_S))
    echo "   ⚠️  pnpm audit failed (attempt $try/3), retrying in ${backoff}s..."
    sleep "$backoff"
  fi
done

if [ -z "$HIGH" ]; then
# A distinct line, so the nightly report shows a skip, not a clean run.
  echo "SKIPPED: pnpm audit — the npm registry was unreachable after 3 attempts"
elif [ "$HIGH" -gt 0 ]; then
  echo "❌ Found $HIGH high/critical severity vulnerabilities in production dependencies"
  echo ""
  pnpm audit --audit-level=high --prod 2>/dev/null || true
  echo ""
  echo "Fix: run 'pnpm audit --fix' or add overrides to package.json"
  STATUS=1
else
  echo "✅ No high/critical vulnerabilities in production dependencies"
fi

exit "$STATUS"
