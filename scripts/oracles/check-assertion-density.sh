#!/usr/bin/env bash
# Soft oracle: flags test files with a low expect-per-test ratio; the warnings are its output.

set -euo pipefail

THRESHOLD="${ASSERTION_DENSITY_THRESHOLD:-1.5}"
WARN_COUNT=0
TOTAL_FILES=0
TOTAL_EXPECTS=0
TOTAL_TESTS=0

mapfile -t TEST_FILES < <(find packages workers -name '*.test.ts' -not -path '*/node_modules/*' -not -path '*/dist/*' | sort)

if [[ ${#TEST_FILES[@]} -eq 0 ]]; then
  echo "⚠ No test files found"
  exit 0
fi

echo "📊 Assertion Density Check (threshold: ${THRESHOLD} expects/test)"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

for file in "${TEST_FILES[@]}"; do
  expects=$(grep -cE 'expect\(' "$file" 2>/dev/null || echo 0)
  tests=$(grep -cE '\bit\(' "$file" 2>/dev/null || echo 0)

  if [[ "$tests" -eq 0 ]]; then
    continue
  fi

  TOTAL_FILES=$((TOTAL_FILES + 1))
  TOTAL_EXPECTS=$((TOTAL_EXPECTS + expects))
  TOTAL_TESTS=$((TOTAL_TESTS + tests))

  # Calculate ratio using awk (no bc dependency)
  ratio=$(awk "BEGIN { printf \"%.2f\", $expects / $tests }")

  below=$(awk "BEGIN { print ($ratio < $THRESHOLD) ? 1 : 0 }")
  if [[ "$below" -eq 1 ]]; then
    WARN_COUNT=$((WARN_COUNT + 1))
    echo "⚠ ${file}"
    echo "  ${expects} expects / ${tests} tests = ${ratio} (below ${THRESHOLD})"
  fi
done

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if [[ "$TOTAL_TESTS" -gt 0 ]]; then
  OVERALL=$(awk "BEGIN { printf \"%.2f\", $TOTAL_EXPECTS / $TOTAL_TESTS }")
  echo "📈 Overall: ${TOTAL_EXPECTS} expects / ${TOTAL_TESTS} tests = ${OVERALL} expects/test"
fi

echo "📁 Files checked: ${TOTAL_FILES}"

if [[ "$WARN_COUNT" -gt 0 ]]; then
  echo "⚠ ${WARN_COUNT} file(s) below threshold of ${THRESHOLD} expects/test"
else
  echo "✅ All test files meet assertion density threshold"
fi

# Exits 0 whatever it finds: a soft gate, so only the warnings report
exit 0
