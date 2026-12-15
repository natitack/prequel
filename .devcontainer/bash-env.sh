# Per-shell environment for every shell in the dev container: the pnpm store beside a worktree,
# no empty credential, and the one model route an agent takes (scripts/dev/ai-env.sh).

_prequel_load_env() {
  # A worktree uses the store beside its root, since pnpm hardlinks only within one filesystem.
  _prequel_wt_root="${PREQUEL_WORKTREE_ROOT:-${XDG_DATA_HOME:-$HOME/.local/share}/prequel/worktrees}"
  case "$PWD/" in
    "$_prequel_wt_root"/*)
      export pnpm_config_store_dir="${_prequel_wt_root%/*}/.pnpm-store"
      export npm_config_store_dir="$pnpm_config_store_dir"
      ;;
  esac
  unset _prequel_wt_root

  if [ -n "${_PREQUEL_ENV_LOADED:-}" ]; then
    return 0
  fi

  # An empty credential reads as set and wrangler calls it invalid, so it is unset before ai-env.sh.
  local _name
  for _name in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID ANTHROPIC_API_KEY OPENROUTER_API_KEY; do
    if [ -z "${!_name:-}" ]; then
      unset "$_name"
    fi
  done

  local _ai_env
  _ai_env="$(dirname "${BASH_SOURCE[0]}")/../scripts/dev/ai-env.sh"
  [ -r "$_ai_env" ] && . "$_ai_env"

  export _PREQUEL_ENV_LOADED=1
}

_prequel_load_env || true
unset -f _prequel_load_env
