# Sourced by every dev-container shell and agent-acp.sh: the one model route for Claude Code and
# OpenCode, a host key else the one `pnpm run ai:key` stored. See docs/devcontainer.md#model-routes.

_prequel_ai_env() {
  if [ -z "${ANTHROPIC_API_KEY:-}" ] && [ -z "${OPENROUTER_API_KEY:-}" ]; then
    local file="${XDG_DATA_HOME:-$HOME/.local/share}/prequel/ai-key.env"
    local key value
    if [ -r "$file" ]; then
      while IFS='=' read -r key value; do
        case "$key" in
          ANTHROPIC_API_KEY | OPENROUTER_API_KEY) [ -n "$value" ] && export "$key=$value" ;;
        esac
      done <"$file"
    fi
  fi

  local route="${PREQUEL_AI:-}"
  if [ -z "$route" ]; then
    if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
      route=anthropic
    elif [ -n "${OPENROUTER_API_KEY:-}" ]; then
      route=openrouter
    else
      route=off
    fi
  fi

  case "$route" in
    anthropic)
      [ -n "${ANTHROPIC_API_KEY:-}" ] || return 0
      ;;
    openrouter)
      [ -n "${OPENROUTER_API_KEY:-}" ] || return 0
      # OpenCode reads OPENROUTER_API_KEY itself; Claude Code takes OpenRouter's Anthropic endpoint.
      export ANTHROPIC_BASE_URL="https://openrouter.ai/api"
      export ANTHROPIC_AUTH_TOKEN="$OPENROUTER_API_KEY"
      export ANTHROPIC_API_KEY=""
      ;;
    *)
      return 0
      ;;
  esac
  export PREQUEL_AI_ROUTE="$route"
}

_prequel_ai_env || true
unset -f _prequel_ai_env
