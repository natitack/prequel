# Sourced by every dev-container shell and agent-acp.sh: the model route for Claude Code and
# OpenCode, a host key else the one `pnpm run ai:key` stored. A harness the file scopes to it takes
# its own route through `prequel_ai_apply`. See docs/devcontainer.md#model-routes.

# The host's keys, taken once: a child shell's inherited route is no host key.
if [ -z "${_PREQUEL_AI_HOST_TAKEN:-}" ]; then
  export _PREQUEL_AI_HOST_ANTHROPIC="${ANTHROPIC_API_KEY:-}"
  export _PREQUEL_AI_HOST_OPENROUTER="${OPENROUTER_API_KEY:-}"
  export _PREQUEL_AI_HOST_TAKEN=1
fi

# Undoes a route a parent shell exported, so this shell takes the one the key file names now.
_prequel_ai_reset() {
  [ -n "${PREQUEL_AI_ROUTE:-}" ] || return 0
  if [ "$PREQUEL_AI_ROUTE" = openrouter ]; then
    unset ANTHROPIC_BASE_URL ANTHROPIC_AUTH_TOKEN
  fi
  unset PREQUEL_AI_ROUTE ANTHROPIC_API_KEY OPENROUTER_API_KEY
  [ -z "$_PREQUEL_AI_HOST_ANTHROPIC" ] || export ANTHROPIC_API_KEY="$_PREQUEL_AI_HOST_ANTHROPIC"
  [ -z "$_PREQUEL_AI_HOST_OPENROUTER" ] || export OPENROUTER_API_KEY="$_PREQUEL_AI_HOST_OPENROUTER"
  return 0
}

# A stored line is `name=value`, or `harness:name=value` for one harness; only the key variables
# and a harness's `PREQUEL_AI` are read, into `_PREQUEL_AI_STORED_<scope>_<name>`.
_prequel_ai_load_stored() {
  local file="${XDG_CONFIG_HOME:-$HOME/.config}/prequel/ai-key.env"
  if [ ! -r "$file" ]; then
    file="${XDG_DATA_HOME:-$HOME/.local/share}/prequel/ai-key.env"
  fi
  local key value scope name stale
  for stale in "${!_PREQUEL_AI_STORED_@}"; do unset "$stale"; done
  [ -r "$file" ] || return 0
  while IFS='=' read -r key value; do
    [ -n "$value" ] || continue
    case "$key" in
      *:*)
        scope="${key%%:*}"
        name="${key#*:}"
        ;;
      *)
        scope=all
        name="$key"
        ;;
    esac
    case "$scope:$name" in
      all:ANTHROPIC_API_KEY | all:OPENROUTER_API_KEY | \
        claude:ANTHROPIC_API_KEY | claude:OPENROUTER_API_KEY | claude:PREQUEL_AI | \
        opencode:ANTHROPIC_API_KEY | opencode:OPENROUTER_API_KEY | opencode:PREQUEL_AI)
        printf -v "_PREQUEL_AI_STORED_${scope}_${name}" '%s' "$value"
        ;;
    esac
  done <"$file"
  return 0
}

# The route named for a harness: its stored `PREQUEL_AI`, else `PREQUEL_AI_<harness>`.
_prequel_ai_own_route() {
  local stored="_PREQUEL_AI_STORED_$1_PREQUEL_AI" env_name
  case "$1" in
    claude) env_name=PREQUEL_AI_CLAUDE ;;
    opencode) env_name=PREQUEL_AI_OPENCODE ;;
    *) return 0 ;;
  esac
  printf '%s' "${!stored:-${!env_name:-}}"
}

_prequel_ai_has_own() {
  local name var
  case "$1" in claude | opencode) ;; *) return 1 ;; esac
  [ -n "$(_prequel_ai_own_route "$1")" ] && return 0
  for name in ANTHROPIC_API_KEY OPENROUTER_API_KEY; do
    var="_PREQUEL_AI_STORED_$1_$name"
    [ -n "${!var:-}" ] && return 0
  done
  return 1
}

# Takes the shell-wide route, or a harness's own when it has one. That starts from a clean slate,
# so a key meant for the other harness cannot leak.
prequel_ai_apply() {
  local harness="${1:-}" ant="$_PREQUEL_AI_HOST_ANTHROPIC" or="$_PREQUEL_AI_HOST_OPENROUTER"
  local route="${PREQUEL_AI:-}" own=0 var own_ant own_or want

  if [ -z "$ant" ] && [ -z "$or" ]; then
    ant="${_PREQUEL_AI_STORED_all_ANTHROPIC_API_KEY:-}"
    or="${_PREQUEL_AI_STORED_all_OPENROUTER_API_KEY:-}"
  fi

  if _prequel_ai_has_own "$harness"; then
    own=1
    var="_PREQUEL_AI_STORED_${harness}_ANTHROPIC_API_KEY"
    own_ant="${!var:-}"
    var="_PREQUEL_AI_STORED_${harness}_OPENROUTER_API_KEY"
    own_or="${!var:-}"
    want="$(_prequel_ai_own_route "$harness")"
    if [ -n "$own_ant" ]; then
      ant="$own_ant" or="" route=anthropic
    elif [ -n "$own_or" ]; then
      ant="" or="$own_or" route=openrouter
    elif [ -n "$want" ]; then
      route="$want"
    fi
    unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_BASE_URL OPENROUTER_API_KEY PREQUEL_AI_ROUTE
  fi

  if [ -z "$route" ]; then
    if [ -n "$ant" ]; then
      route=anthropic
    elif [ -n "$or" ]; then
      route=openrouter
    else
      route=off
    fi
  fi

  case "$route" in
    anthropic)
      [ -n "$ant" ] || return 0
      export ANTHROPIC_API_KEY="$ant"
      ;;
    openrouter)
      [ -n "$or" ] || return 0
      export OPENROUTER_API_KEY="$or"
      # OpenCode reads OPENROUTER_API_KEY itself; Claude Code takes OpenRouter's Anthropic endpoint.
      if [ "$own" = 0 ] || [ "$harness" = claude ]; then
        export ANTHROPIC_BASE_URL="https://openrouter.ai/api"
        export ANTHROPIC_AUTH_TOKEN="$or"
        export ANTHROPIC_API_KEY=""
      fi
      ;;
    *)
      return 0
      ;;
  esac
  export PREQUEL_AI_ROUTE="$route"
  return 0
}

_prequel_ai_reset || true
_prequel_ai_load_stored || true
prequel_ai_apply || true

# A variable cannot differ per program, so a harness with its own route starts through a function
# that takes the route in a subshell; no shell inherits a function, so each defines its own.
for _prequel_ai_fn in claude opencode; do
  if declare -f "$_prequel_ai_fn" 2>/dev/null | grep -q prequel_ai_apply; then
    unset -f "$_prequel_ai_fn"
  fi
done
unset _prequel_ai_fn
if _prequel_ai_has_own claude; then
  claude() { (
    prequel_ai_apply claude
    command claude "$@"
  ); }
fi
if _prequel_ai_has_own opencode; then
  opencode() { (
    prequel_ai_apply opencode
    command opencode "$@"
  ); }
fi
