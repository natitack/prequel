# Dev Container

The container definition lives in [.devcontainer/](../.devcontainer/). Open the repository folder in
**Zed** ([zed.md](./zed.md)) or in VS Code (**Dev Containers: Reopen in Container**). The container
builds and provisions itself; what is left afterwards is two sign-ins.

## On a Windows host

Use Docker Desktop's WSL 2 backend and clone inside the distro (`~/src/prequel` in a WSL shell), not
onto `C:`, where the bind mount crosses 9p: installs crawl and watchers poll. Zed opens WSL folders
(**projects: open wsl**), but its docs do not say **Open in Container** works from one; VS Code's
**WSL**, then **Reopen in Container**, does. A host key comes from the environment of the editor
that creates the container.

## What it installs

| Where            | What                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------- |
| Image            | Node 24 (matching `.nvmrc`), corepack for the pnpm `packageManager` pins, `jq`, `ss`         |
| Image            | gitleaks at a pinned version and checksum, the binary the pre-commit hook scans with         |
| Image            | Claude Code, from the official native installer (`~/.local/bin/claude`); it updates itself   |
| Image            | Playwright's system libraries for Chromium; starship, fzf, bat, fd, eza, zoxide, delta, tmux |
| Feature          | GitHub CLI (`gh`), pinned in `devcontainer-lock.json`                                        |
| `post-create.sh` | corepack's pnpm, and the checkout trusted as a git `safe.directory`                          |
| `post-create.sh` | `pnpm install`, `pnpm run worktree:init` (git hooks, built packages), Playwright's Chromium  |
| `post-create.sh` | OpenCode at the version in `opencode-pin.sh`, the shell configuration, then `pnpm run setup` |
| `post-start.sh`  | `gh auth setup-git` when `gh` is signed in, and git identity from the volume                 |
| `post-start.sh`  | Drops a VS Code git or Docker credential helper whose `/tmp` script is gone                  |
| `post-start.sh`  | Prints the sign-ins still owed (`auth-status.sh`)                                            |

## How it starts

[docker-compose.yml](../.devcontainer/docker-compose.yml) defines one service, `dev`. Its command
is [container-start.sh](../.devcontainer/container-start.sh) in front of `sleep infinity`, and on
every start that script runs `post-create.sh` and then `post-start.sh`, in the background, as
`node`, under one lock. That is what provisions the container under Zed, which runs no lifecycle
hooks. VS Code also runs both hooks as `postCreateCommand` and `postStartCommand`; they wait on the
same lock, so VS Code attaches once provisioning has finished. `post-create.sh` leaves a `created`
marker and exits early when it finds one, so it runs once per container; `post-start.sh` is cheap
and idempotent, so running it twice is harmless.

Provisioning state is in `~/.local/state/prequel/container/`:

```bash
cat ~/.local/state/prequel/container/status   # running <hook>, then ok or failed <hook> (exit <n>)
less ~/.local/state/prequel/container/log     # everything the two hooks printed
```

No step is fatal: a failed install is logged as a `WARNING` and the run goes on. To run them again:

```bash
bash .devcontainer/post-create.sh --force
bash .devcontainer/post-start.sh
```

## Sign in

`bash .devcontainer/auth-status.sh` lists what is done and what is not, and a new terminal prints the
same list while anything is missing.

1. **GitHub:** `gh auth login`. It prints a device code to enter in a host browser.
   `post-start.sh` then wires git to it (`gh auth setup-git`).
2. **Cloudflare, and the agents' model:** `pnpm run cf:login`. Its `wrangler login` listens on
   `0.0.0.0`, where the host browser's callback to the published port arrives (`-- --device` where
   it cannot). Then, unless a key already gives the agents a model, it runs `pnpm run ai:gateway`
   ([Model routes](#model-routes)).

### Model routes

Every shell sources `scripts/dev/ai-env.sh` (through `bash-env.sh`), as does `agent-acp.sh`, which
Zed starts for an agent thread ([zed.md](zed.md#agents)). It picks one route for Claude Code and
OpenCode, first match wins, and exports it as `PREQUEL_AI_ROUTE`:

| Route        | When                          | What it exports                                                     |
| ------------ | ----------------------------- | ------------------------------------------------------------------- |
| `anthropic`  | `ANTHROPIC_API_KEY` is set    | nothing: both agents read the key                                   |
| `openrouter` | `OPENROUTER_API_KEY` is set   | Claude Code's `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN`       |
| `gateway`    | `pnpm run ai:gateway` has run | `ANTHROPIC_BASE_URL` and `ANTHROPIC_CUSTOM_HEADERS` for the gateway |
| none         | none of these                 | nothing, so a `claude` `/login` or `opencode auth login` applies    |

`PREQUEL_AI=anthropic|openrouter|gateway|off` forces one; `off` keeps a Claude subscription login in
charge even with the gateway set up. Claude Code's `/status` shows the base URL in use.

`pnpm run ai:gateway` (`scripts/dev/ai-gateway.mjs`) finds or creates the gateway `prequel` (no
caching, no prompt logs) and an API token with **Account · AI Gateway · Run**, both with the
wrangler login when Cloudflare allows it. Where it does not, it prints the dashboard's token page,
prefilled when it can be, and takes the token at a hidden prompt. The token goes to
`~/.local/share/prequel/ai-gateway.env` (mode 600, on a volume), and OpenCode's Anthropic provider
is pointed at the gateway in OpenCode's own user config under `~/.config/opencode/`. Requests are
paid from the account's Unified Billing credits, bought under AI Gateway in the dashboard;
Cloudflare adds 5% to each purchase. `pnpm run ai:gateway -- --remove` takes both back out.

The two keys pass through from the environment of whatever starts the container (the editor, or
`docker compose`). An unset host variable stays unset in the container, and `bash-env.sh` unsets an
empty one, since an empty key reads as an invalid one. A key changed on the host reaches the
container only when it is recreated ([Rebuilding](#rebuilding)).

Set a git identity once; it is kept on a volume:

```bash
git config --file ~/.local/share/prequel/gitconfig user.name  "Your Name"
git config --file ~/.local/share/prequel/gitconfig user.email "you@example.com"
bash .devcontainer/post-start.sh
```

## What survives a rebuild

A rebuild replaces the container and its home directory. Named volumes, which Compose creates on
first start, keep everything a sign-in writes:

| Volume            | Mounted at                | Holds                                                                      |
| ----------------- | ------------------------- | -------------------------------------------------------------------------- |
| `claude`          | `~/.claude`               | Claude Code's login, settings and `.claude.json` (via `CLAUDE_CONFIG_DIR`) |
| `gh`              | `~/.config/gh`            | The GitHub CLI token                                                       |
| `wrangler`        | `~/.config/.wrangler`     | wrangler's OAuth login                                                     |
| `opencode-config` | `~/.config/opencode`      | OpenCode's configuration                                                   |
| `opencode-data`   | `~/.local/share/opencode` | OpenCode's auth and sessions                                               |
| `data`            | `~/.local/share/prequel`  | Worktrees, their pnpm store, and the git identity file                     |
| `cache`           | `~/.cache`                | corepack's pnpm, the Playwright browser, other caches                      |
| `history`         | `/commandhistory`         | Shell history                                                              |

The checkout is a bind mount, so it survives too, and so does its pnpm store, `.pnpm-store/` inside
it: pnpm hardlinks only within one filesystem, so the store has to share the checkout's.

Volumes take their names from the Compose project, `prequel`: rename `name:` in
`docker-compose.yml` in a fork, or two projects share one set. `docker compose -f
.devcontainer/docker-compose.yml down -v` deletes them, sign-ins included.

## Ports

`docker-compose.yml` publishes three ports on the host's loopback, for every editor:

| Port | What                                                               |
| ---- | ------------------------------------------------------------------ |
| 1910 | The front door to the dev stack: `http://<product>.localhost:1910` |
| 5198 | The design lab                                                     |
| 8976 | `wrangler login`'s OAuth callback                                  |

VS Code also forwards any other port a process opens, silently. Zed forwards nothing else; reach
other ports from a container shell.

**Containers side by side need their own ports**, equal on host and container since local origins
carry them; `front-door.test.mjs` fails while any copy differs.

## Rebuilding

VS Code: **Dev Containers: Rebuild Container**. Zed has no rebuild command: quit it, remove the
container from a host terminal, and open the folder again.

```bash
docker compose -f .devcontainer/docker-compose.yml rm -sf dev
```

## Troubleshooting

- **`wrangler login` never completes.** The callback did not reach the container. Use
  `pnpm run cf:login -- --device`, which needs no callback, or check from the host that
  `docker ps` shows `127.0.0.1:8976->8976/tcp`.
- **Commands are missing or `node_modules` is empty.** Provisioning failed or is still running: read
  `~/.local/state/prequel/container/status` and `log`, then rerun `post-create.sh --force`.
- **`claude` asks to set up again after a rebuild.** `CLAUDE_CONFIG_DIR` must be `/home/node/.claude`
  (`echo $CLAUDE_CONFIG_DIR`); the image sets it.
- **The container will not start: a port is allocated or not available.** Something on the host
  holds 1910, 5198 or 8976, or Windows reserved it
  (`netsh interface ipv4 show excludedportrange protocol=tcp`). Stop it, or move this checkout's
  ports ([Ports](#ports)).
- **`git` reports dubious ownership.** `post-create.sh` adds the checkout to `safe.directory`;
  `git config --global --add safe.directory "$PWD"` does it by hand.

More: [troubleshooting.md](./troubleshooting.md), [AGENTS.md](../AGENTS.md), [README.md](../README.md).
