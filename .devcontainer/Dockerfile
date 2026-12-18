FROM mcr.microsoft.com/devcontainers/javascript-node:24

# scripts/dev needs jq and ss; a base bump that drops either breaks `pnpm run dev` silently.
RUN apt-get update \
    && apt-get install -y --no-install-recommends jq iproute2 \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

ARG GITLEAKS_VERSION=8.30.1
ARG GITLEAKS_SHA256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
RUN curl -fsSL --retry 3 -o /tmp/gitleaks.tgz \
       "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" \
    && echo "${GITLEAKS_SHA256}  /tmp/gitleaks.tgz" | sha256sum -c - \
    && tar -C /usr/local/bin -xzf /tmp/gitleaks.tgz gitleaks \
    && rm /tmp/gitleaks.tgz \
    && gitleaks version

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       starship fzf bat fd-find eza zoxide git-delta tmux \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

RUN npx --yes playwright install-deps chromium

RUN mkdir -p /home/node/.cache /home/node/.claude /home/node/.config/gh /home/node/.config/opencode \
       /home/node/.config/prequel /home/node/.config/.wrangler /home/node/.local/bin \
       /home/node/.local/share/opencode /home/node/.local/share/prequel/worktrees \
       /commandhistory /workspaces \
    && chown -R node:node /home/node /commandhistory \
    && ln -s /home/node/.local/share/prequel/worktrees /workspaces/worktrees

RUN printf '\n# devcontainer: mirror $BASH_ENV into interactive shells\n[ -n "$BASH_ENV" ] && [ -r "$BASH_ENV" ] && . "$BASH_ENV"\n' >> /etc/bash.bashrc

# claude installs to ~/.local/bin and OpenCode (post-create) to ~/.opencode/bin. Both are on PATH
# for every process, including an editor's agent server, which reads no shell rc file.
ENV PATH="/home/node/.local/bin:/home/node/.opencode/bin:${PATH}"

COPY --chmod=0755 browser.sh /usr/local/bin/prequel-browser
ENV BROWSER=/usr/local/bin/prequel-browser
RUN ln -s /usr/local/bin/prequel-browser /usr/local/bin/xdg-open

COPY --chmod=0755 agent-acp-wrapper.sh /usr/local/bin/prequel-agent-acp

# Claude Code keeps .claude.json beside its credentials, on the volume, only when this is set.
ENV CLAUDE_CONFIG_DIR=/home/node/.claude

ARG CLAUDE_CODE_VERSION=stable
USER node
RUN curl -fsSL --retry 3 -o /tmp/claude-install.sh https://claude.ai/install.sh \
    && bash /tmp/claude-install.sh "${CLAUDE_CODE_VERSION}" \
    && rm /tmp/claude-install.sh \
    && claude --version
USER root
