# Sourced by every dev-container shell and by agent-acp.sh: the one route Claude Code and OpenCode
# reach a model by, first match wins: ANTHROPIC_API_KEY, OPENROUTER_API_KEY, then the Cloudflare AI
# Gateway once `pnpm run ai:gateway` has run. PREQUEL_AI forces one, or `off`. The table and the
# reasons are in docs/devcontainer.md#model-routes.

_prequel_ai_env() {
  local file="${XDG_DATA_HOME:-$HOME/.local/share}/prequel/ai-gateway.env"
  local account="" gateway="" token="" key value
  if [ -r "$file" ]; then
    while IFS='=' read -r key value; do
      case "$key" in
        PREQUEL_AIG_ACCOUNT_ID) account="$value" ;;
        PREQUEL_AIG_GATEWAY_ID) gateway="$value" ;;
        PREQUEL_AIG_TOKEN) token="$value" ;;
      esac
    done <"$file"
  fi
  local has_gateway=""
  [ -n "$account" ] && [ -n "$gateway" ] && [ -n "$token" ] && has_gateway=1

  local route="${PREQUEL_AI:-}"
  if [ -z "$route" ]; then
    if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
      route=anthropic
    elif [ -n "${OPENROUTER_API_KEY:-}" ]; then
      route=openrouter
    elif [ -n "$has_gateway" ]; then
      route=gateway
    else
      route=off
    fi
  fi

  [ -n "$has_gateway" ] && [ "$route" != off ] && export CF_AIG_TOKEN="$token"

  case "$route" in
    anthropic)
      [ -n "${ANTHROPIC_API_KEY:-}" ] || return 0
      ;;
    openrouter)
      [ -n "${OPENROUTER_API_KEY:-}" ] || return 0
      export ANTHROPIC_BASE_URL="https://openrouter.ai/api"
      export ANTHROPIC_AUTH_TOKEN="$OPENROUTER_API_KEY"
      export ANTHROPIC_API_KEY=""
      ;;
    gateway)
      [ -n "$has_gateway" ] || return 0
      # With Unified Billing the API key is a placeholder, so it carries the gateway token too.
      export ANTHROPIC_BASE_URL="https://gateway.ai.cloudflare.com/v1/$account/$gateway/anthropic"
      export ANTHROPIC_API_KEY="$token"
      export ANTHROPIC_CUSTOM_HEADERS="cf-aig-authorization: Bearer $token"
      ;;
    *)
      return 0
      ;;
  esac
  export PREQUEL_AI_ROUTE="$route"
}

_prequel_ai_env || true
unset -f _prequel_ai_env
