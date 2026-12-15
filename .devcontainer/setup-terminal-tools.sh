#!/usr/bin/env bash
# Terminal tool configuration and OpenCode, called from post-create.sh. Idempotent.

set -uo pipefail

echo "Configuring terminal tools..."

cat > ~/.bashrc_devcontainer_tools << 'TOOLS'
# History on the history volume, appended after every command so a rebuild loses none of it.
export HISTFILE=/commandhistory/.bash_history
shopt -s histappend
PROMPT_COMMAND="history -a${PROMPT_COMMAND:+; $PROMPT_COMMAND}"

# Starship prompt (guarded — if apt failed, don't break every shell)
command -v starship &>/dev/null && eval "$(starship init bash)"

# fzf keybindings: Ctrl+R (history), Ctrl+T (files), Alt+C (cd)
command -v fzf &>/dev/null && eval "$(fzf --bash)"

# zoxide: smart cd (use 'z')
command -v zoxide &>/dev/null && eval "$(zoxide init bash)"

# Modern CLI aliases. `ls` keeps its own output, which pipelines depend on. bat installs as
# batcat on Debian, fd-find as fdfind.
alias bat="batcat"
alias fd="fdfind"
alias ll="eza -la --git"
alias la="eza -a"
alias tree="eza --tree --git-ignore"

# npm -> pnpm: this repository is pnpm-only, and a stray `npm install` writes a package-lock.json.
alias npm="pnpm"
alias npx="pnpm dlx"

# pnpm completions (idempotent — safe on every shell start)
eval "$(pnpm completion bash 2>/dev/null)" || true
TOOLS

DEVCONTAINER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# A new terminal names any sign-in still owed, and says nothing once there is none.
printf '[ -r "%s/auth-status.sh" ] && bash "%s/auth-status.sh" --if-missing\n' "$DEVCONTAINER_DIR" \
  "$DEVCONTAINER_DIR" >> ~/.bashrc_devcontainer_tools

touch ~/.bashrc
grep -q "bashrc_devcontainer_tools" ~/.bashrc \
  || echo '[ -f ~/.bashrc_devcontainer_tools ] && source ~/.bashrc_devcontainer_tools' >> ~/.bashrc

# zsh gets the npm aliases only: bash-env.sh exports no credentials for it to mirror.
if [ -f ~/.zshrc ] && ! grep -q "npm -> pnpm aliases" ~/.zshrc 2>/dev/null; then
  cat >> ~/.zshrc << 'ZSHENV'

# npm -> pnpm aliases (this project uses pnpm)
alias npm="pnpm"
alias npx="pnpm dlx"
ZSHENV
fi

mkdir -p ~/.config
cp "$DEVCONTAINER_DIR/starship.toml" ~/.config/starship.toml
cp "$DEVCONTAINER_DIR/tmux.conf" ~/.tmux.conf

# The pager is set only when ~/.gitconfig is writable; a dotfiles manager may mount it read-only.
if command -v delta &>/dev/null; then
  if git config --global --add delta.__test true 2>/dev/null \
     && git config --global --unset delta.__test 2>/dev/null; then
    git config --global core.pager delta
    git config --global interactive.diffFilter 'delta --color-only'
    git config --global delta.navigate true
    git config --global delta.side-by-side true
    git config --global delta.line-numbers true
    git config --global merge.conflictStyle zdiff3
  else
    echo "  WARNING: ~/.gitconfig is read-only (dotfiles mount?) — skipping delta config"
  fi
else
  echo "  WARNING: delta not installed — skipping git pager config"
fi

# Timeout-bounded and non-fatal: the repository builds and tests without OpenCode.
# shellcheck source=opencode-pin.sh
. "$(dirname "${BASH_SOURCE[0]}")/opencode-pin.sh"
echo "Installing OpenCode CLI $OPENCODE_VERSION..."
OPENCODE_INSTALL="$(mktemp)"
if timeout 30 curl -fsSL https://opencode.ai/install -o "$OPENCODE_INSTALL" 2>/dev/null; then
  bash "$OPENCODE_INSTALL" --version "$OPENCODE_VERSION" --no-modify-path || echo "  WARNING: OpenCode install script failed — continuing without it"
else
  echo "  WARNING: OpenCode install failed or timed out — continuing without it"
fi
rm -f "$OPENCODE_INSTALL"
# The installer is checked, not trusted, to honour the pin.
if command -v opencode &>/dev/null && [ "$(opencode --version 2>/dev/null)" != "$OPENCODE_VERSION" ]; then
  echo "  WARNING: OpenCode is $(opencode --version 2>/dev/null), not its pin $OPENCODE_VERSION"
fi

exit 0
