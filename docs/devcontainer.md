# Dev Container

The container definition lives in [.devcontainer/](../.devcontainer/). Open the repository folder in
**Zed** ([zed.md](./zed.md)) or in VS Code (**Dev Containers: Reopen in Container**). It provisions
itself; what is left is two sign-ins.

## On a Windows host

Use Docker Desktop's WSL 2 backend and clone inside the distro (`~/src/prequel`), not onto `C:`,
where installs crawl and watchers poll. Zed opens WSL folders
(**projects: open wsl**) but does not document **Open in Container** from one; VS Code's **WSL**,
then **Reopen in Container**, works.

## What it installs

| Where            | What                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------- |
| Image            | Node 24 (matching `.nvmrc`), corepack for the pnpm `packageManager` pins, `jq`, `ss`         |
| Image            | gitleaks at a pinned version and checksum, the binary the pre-commit hook scans with         |
| Image            | Claude Code, from the official native installer (`~/.local/bin/claude`); it updates itself   |
| Image            | Playwright's system libraries for Chromium; starship, fzf, bat, fd, eza, zoxide, delta, tmux |
| Image            | `browser.sh` as `$BROWSER` and `xdg-open`: a URL to open becomes a terminal link to click    |
| Feature          | GitHub CLI (`gh`), pinned in `devcontainer-lock.json`                                        |
| `post-create.sh` | corepack's pnpm, and the checkout trusted as a git `safe.directory`                          |
| `post-create.sh` | `pnpm install`, `pnpm run worktree:init` (git hooks, built packages), Playwright Chromium    |
| `post-create.sh` | OpenCode at the version in `opencode-pin.sh`, the shell configuration, then `pnpm run setup` |
| `post-start.sh`  | `gh auth setup-git` once `gh` is signed in, and git identity from the volume                 |
| `post-start.sh`  | Drops a stale VS Code credential helper; prints the sign-ins still owed (`auth-status.sh`)   |

## How it starts

[docker-compose.yml](../.devcontainer/docker-compose.yml) defines one service, `dev`, whose command
is [container-start.sh](../.devcontainer/container-start.sh) in front of `sleep infinity`. On every
start that script runs `post-create.sh` then `post-start.sh`, in the background, as `node`, under
one lock: that provisions the container under Zed, which runs no lifecycle hooks. VS Code also runs
both as lifecycle hooks, which wait on the same lock.

Provisioning state is in `~/.local/state/prequel/container/`:

```bash
cat ~/.local/state/prequel/container/status   # running <hook>, then ok or failed <hook> (exit <n>)
less ~/.local/state/prequel/container/log     # everything the two hooks printed
```

No step is fatal: a failure is logged as a `WARNING`. To run them again:

```bash
bash .devcontainer/post-create.sh --force
bash .devcontainer/post-start.sh
```

## Sign in

`bash .devcontainer/auth-status.sh` lists what is done; a new terminal prints it while any is
missing.

1. **GitHub:** `gh auth login`. It prints a device code to enter in a host browser.
   `post-start.sh` then wires git to it (`gh auth setup-git`).
2. **Cloudflare:** `pnpm run cf:login`. Its `wrangler login` listens on `0.0.0.0`, where the host
   browser's callback to the published port arrives (`-- --device` where it cannot).
3. **The agents' model:** `pnpm run ai:key`, which asks for a provider and its key
   ([Model routes](#model-routes)), or a `claude` `/login` or `opencode auth login`.

### Model routes

Every shell sources `scripts/dev/ai-env.sh` (through `bash-env.sh`), as does `agent-acp.sh`, which
Zed starts for an agent thread ([zed.md](zed.md#agents)). It picks one route for Claude Code and
OpenCode, first match wins, and exports it as `PREQUEL_AI_ROUTE`:

| Route        | When                        | What it exports                                                                              |
| ------------ | --------------------------- | -------------------------------------------------------------------------------------------- |
| `anthropic`  | `ANTHROPIC_API_KEY` is set  | nothing: both agents read the key                                                            |
| `openrouter` | `OPENROUTER_API_KEY` is set | Claude Code's `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN`; OpenCode reads the key itself |
| none         | neither                     | nothing, so a `claude` `/login` or `opencode auth login` applies                             |

A key comes from the host first, else from the one `pnpm run ai:key` stored.
`PREQUEL_AI=anthropic|openrouter|off` forces a route; `off` keeps a subscription login in charge
despite a key. Claude Code's `/status` shows the base URL in use.

`pnpm run ai:key` (`scripts/dev/ai-key.mjs`) takes `anthropic` or `openrouter`, then the key at a
hidden prompt (or stdin), into `~/.config/prequel/ai-key.env` (mode 600, on the shared `identity`
volume, so it survives a rebuild). `-- --remove` deletes it. A running terminal keeps its route;
each new shell, `exec bash -l` or a child `bash` included, reads the file again.

**One route per harness.** `--for claude|opencode` gives a harness its own key, provider or login:

```bash
pnpm run ai:key -- anthropic --for claude     # Claude Code: this Anthropic key
pnpm run ai:key -- openrouter --for opencode  # OpenCode: this OpenRouter key
pnpm run ai:key -- off --for claude           # Claude Code: its `/login`, despite any key
pnpm run ai:key -- --remove --for opencode    # back to the shared route
```

A write replaces its own scope only (`--for all`, or none, is the shared key). The file holds
`name=value` and `harness:name=value` lines; a harness takes its own line (which beats a host key),
else `PREQUEL_AI_CLAUDE` or `PREQUEL_AI_OPENCODE`, else the shared route.
For a harness with its own route, `ai-env.sh` defines a `claude` or `opencode` shell function that
takes it in a subshell (`prequel_ai_apply`), as `agent-acp.sh` does for Zed. The
`anthropic.claude-code` extension and non-interactive scripts see the shared route.

A host key passes through from the environment of whatever starts the container; `bash-env.sh`
unsets an empty one. A changed host key reaches the container only when it is recreated
([Rebuilding](#rebuilding)).

Set a git identity once per machine (shared `identity` volume):

```bash
git config --file ~/.config/prequel/gitconfig user.name  "Your Name"
git config --file ~/.config/prequel/gitconfig user.email "you@example.com"
bash .devcontainer/post-start.sh
```

## What survives a rebuild

Named volumes survive container rebuilds:

| Volume            | Mounted at                | Scope   | Holds                                          |
| ----------------- | ------------------------- | ------- | ---------------------------------------------- |
| `claude`          | `~/.claude`               | Shared  | Claude Code login, settings and `.claude.json` |
| `gh`              | `~/.config/gh`            | Shared  | GitHub CLI token                               |
| `identity`        | `~/.config/prequel`       | Shared  | `ai-key.env` and `gitconfig`                   |
| `wrangler`        | `~/.config/.wrangler`     | Shared  | wrangler OAuth login                           |
| `opencode-config` | `~/.config/opencode`      | Shared  | OpenCode config                                |
| `opencode-data`   | `~/.local/share/opencode` | Shared  | OpenCode auth and sessions                     |
| `cache`           | `~/.cache`                | Shared  | corepack pnpm, Playwright Chromium, caches     |
| `data`            | `~/.local/share/prequel`  | Project | Worktrees and their pnpm store                 |
| `history`         | `/commandhistory`         | Project | Shell history                                  |

The checkout bind mount and its `.pnpm-store/` survive too (pnpm hardlinks within one filesystem).

Shared volumes use fixed `prequel-shared-*` names so sign-ins and caches span every prequel-derived
container: **never open an untrusted fork or pull request in one**, as it can use them all. Project volumes follow Compose's `name:`: rename it in a spawned project to isolate
worktrees. `docker compose -f .devcontainer/docker-compose.yml down -v` deletes all attached volumes.

## Ports

`docker-compose.yml` publishes three ports on the host's loopback, for every editor:

| Port | What                                                               |
| ---- | ------------------------------------------------------------------ |
| 1910 | The front door to the dev stack: `http://<product>.localhost:1910` |
| 5198 | The design lab                                                     |
| 8976 | `wrangler login`'s OAuth callback                                  |

VS Code also forwards any port a process opens; Zed forwards no other.

**Containers side by side need their own ports**, equal on host and container since origins carry
them; `front-door.test.mjs` fails while any copy differs.

## Rebuilding

The image (amd64 and arm64) is published weekly. A rebuild reuses the local copy: fetch a newer one
with `docker compose -f .devcontainer/docker-compose.yml pull`. To run an edited `Dockerfile`,
replace `image:` in that file with `build: .`.

VS Code: **Dev Containers: Rebuild Container**. Zed has none: quit it, remove the container from a
host terminal, and reopen the folder.

```bash
docker compose -f .devcontainer/docker-compose.yml rm -sf dev
```

## Troubleshooting

- **`wrangler login` never completes.** The callback did not reach the container. Use
  `pnpm run cf:login -- --device`, or check that `docker ps` shows `127.0.0.1:8976->8976/tcp`.
- **Commands are missing or `node_modules` is empty.** Provisioning failed or is running: read
  `~/.local/state/prequel/container/status` and `log`, then rerun `post-create.sh --force`.
- **`claude` asks to set up again after a rebuild.** `CLAUDE_CONFIG_DIR` must be
  `/home/node/.claude`, as the image sets it.
- **The container will not start: a port is allocated or not available.** The host holds 1910, 5198
  or 8976, or Windows reserved it (`netsh interface ipv4 show excludedportrange protocol=tcp`). Stop
  it, or move this checkout's ports ([Ports](#ports)).
- **`git` reports dubious ownership.** `git config --global --add safe.directory "$PWD"`.

More: [troubleshooting.md](./troubleshooting.md), [AGENTS.md](../AGENTS.md).
