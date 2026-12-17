#!/usr/bin/env bash
# $BROWSER and xdg-open with no desktop: each URL becomes a link to click in the editor's terminal,
# and exit 0 lets a CLI's sign-in go on. VS Code sets $BROWSER to its own helper, which is used.
if [ -x "${BROWSER:-}" ] && [ "$(readlink -f "$BROWSER")" != "$(readlink -f "$0")" ]; then
  exec "$BROWSER" "$@"
fi

# A CLI's detached opener has its output discarded, so the link goes to the nearest ancestor's tty.
out=
if [ "$(readlink /proc/$$/fd/2)" = /dev/null ]; then
  pid=$PPID
  while [ "${pid:-0}" -gt 1 ]; do
    for fd in 2 1; do
      target="$(readlink "/proc/$pid/fd/$fd" 2>/dev/null)"
      case "$target" in
        /dev/pts/*) [ -w "$target" ] && out="$target" && break 2 ;;
      esac
    done
    stat="$(cat "/proc/$pid/stat" 2>/dev/null)" || break
    read -r _ pid _ <<<"${stat##*) }"
  done
fi

for arg in "$@"; do
  # Stripping control characters keeps a URL from driving the terminal.
  url="${arg//[[:cntrl:]]/}"
  link="$url"
  if [[ "$url" =~ ^[A-Za-z][A-Za-z0-9+.-]*:// ]]; then
    link=$'\e]8;;'"$url"$'\e\\'"$url"$'\e]8;;\e\\'
  fi
  if [ -n "$out" ]; then
    printf '\n  Open in your browser (Ctrl+click): %s\n\n' "$link" >"$out" 2>/dev/null
  else
    printf '\n  Open in your browser (Ctrl+click): %s\n\n' "$link" >&2
  fi
done
exit 0
