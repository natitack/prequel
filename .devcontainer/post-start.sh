#!/usr/bin/env bash
#
# Runs on every start, as the remote user. It stays fast and never fails: it is on the start path.

set -uo pipefail

CONTAINER_STATE="${PREQUEL_CONTAINER_STATE:-$HOME/.local/state/prequel/container}"
mkdir -p "$CONTAINER_STATE" 2>/dev/null || true
if [ -z "${PREQUEL_CONTAINER_LOCKED:-}" ] && command -v flock >/dev/null 2>&1; then
  PREQUEL_CONTAINER_LOCKED=1 exec flock -o "$CONTAINER_STATE/lock" bash "${BASH_SOURCE[0]}" "$@"
fi

cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 0

# gh's token is on a volume, but its git wiring is in ~/.gitconfig, which a rebuild wipes.
if gh auth status >/dev/null 2>&1; then
  gh auth setup-git >/dev/null 2>&1 || true
fi

# Drops a VS Code credential helper whose /tmp script is gone: git traces it on every fetch.
while IFS= read -r helper; do
  script="$(grep -o '/tmp/vscode-remote-containers-[^ ]*\.js' <<<"$helper" || true)"
  { [ -n "$script" ] && [ ! -e "$script" ]; } || continue
  git config --global --fixed-value --unset-all credential.helper "$helper" 2>/dev/null || true
  sudo -n git config --system --fixed-value --unset-all credential.helper "$helper" 2>/dev/null || true
done < <(git config --get-all credential.helper 2>/dev/null | sort -u)

# Drops a Docker `credsStore` whose /tmp shim is gone: it fails every image pull.
DOCKER_CONFIG_FILE="${DOCKER_CONFIG:-$HOME/.docker}/config.json"
if [ -r "$DOCKER_CONFIG_FILE" ] && command -v jq >/dev/null 2>&1; then
  store="$(jq -r '.credsStore // empty' "$DOCKER_CONFIG_FILE" 2>/dev/null || true)"
  if [[ "$store" == dev-containers-* ]]; then
    shim="$(command -v "docker-credential-$store" 2>/dev/null || true)"
    script="$([ -n "$shim" ] && grep -o '/tmp/vscode-remote-containers-[^ ]*\.js' "$shim" || true)"
    if [ -z "$shim" ] || { [ -n "$script" ] && [ ! -e "$script" ]; }; then
      trimmed="$(mktemp)"
      jq 'del(.credsStore)' "$DOCKER_CONFIG_FILE" >"$trimmed" && cat "$trimmed" >"$DOCKER_CONFIG_FILE"
      rm -f "$trimmed"
    fi
  fi
fi

# Zed copies no host git identity, and a rebuild wipes ~/.gitconfig, so it lives on a volume.
IDENTITY="${XDG_CONFIG_HOME:-$HOME/.config}/prequel/gitconfig"
LEGACY_IDENTITY="${XDG_DATA_HOME:-$HOME/.local/share}/prequel/gitconfig"
ACTIVE_IDENTITY="$IDENTITY"
if [ ! -r "$ACTIVE_IDENTITY" ] && [ -r "$LEGACY_IDENTITY" ]; then
  ACTIVE_IDENTITY="$LEGACY_IDENTITY"
fi
if [ -r "$ACTIVE_IDENTITY" ] && ! git config --global --get-all include.path 2>/dev/null | grep -qxF "$ACTIVE_IDENTITY"; then
  git config --global --add include.path "$ACTIVE_IDENTITY" || true
fi
if [ -z "$(git config --global --includes user.email 2>/dev/null)" ]; then
  echo "git has no user.email, so a commit will be refused. Once per machine:"
  echo "  git config --file \"$IDENTITY\" user.name  \"Your Name\""
  echo "  git config --file \"$IDENTITY\" user.email \"you@example.com\""
  echo "  bash .devcontainer/post-start.sh"
fi

cat <<'EOF2'

============================================
  prequel dev container
============================================
EOF2
bash .devcontainer/auth-status.sh
cat <<'EOF2'

  Provisioning log: ~/.local/state/prequel/container/log
  Then:             pnpm run dev; pnpm test

EOF2

exit 0
