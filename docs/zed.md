# The dev container from Zed

Zed is the primary editor for this repository's [dev container](./devcontainer.md). This page is
what differs from VS Code; everything else, including the sign-ins, is in devcontainer.md.

## Opening it

Zed needs Docker (or Podman, with `use_podman` in its settings) on the host's `PATH`. Open the
repository folder; Zed offers **Open in Container**. Otherwise run **Project: Open Remote** from the
command palette and pick the dev container. The first open builds the image, which takes a few
minutes; provisioning then runs inside the container in the background.

## A container that provisions itself

Zed runs neither `postCreateCommand` nor `postStartCommand`. The container does not depend on them:
its command is [container-start.sh](../.devcontainer/container-start.sh), which on every start runs
`post-create.sh` (once per container) and `post-start.sh` in the background as `node`. Zed attaches
before that run ends, so the first minutes of a new container can show no `node_modules` yet.

Watch it from a terminal in Zed:

```bash
cat ~/.local/state/prequel/container/status    # running post-create, then ok or failed <hook> (exit <n>)
tail -f ~/.local/state/prequel/container/log   # what the hooks print, as they print it
```

When `status` reads `ok`, the dependencies, git hooks, built packages, Playwright browser and
OpenCode are in place, and a new terminal lists the sign-ins still owed. `failed <hook>` names the
hook; its `WARNING` lines in `log` say which step and the command that retries it.

The script also removes `~/.local/share/zed/server_state` on start: each entry records a server pid,
pids start over in a new container, and Zed's proxy would otherwise act on a stale one.

## What differs from VS Code

| VS Code supplies                          | Under Zed                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| The two lifecycle hooks                   | The container's command runs both ([above](#a-container-that-provisions-itself))               |
| Any listening port, forwarded on demand   | Only the ports Compose publishes: 1900, 5199, 8976. Reach anything else from a container shell |
| The host's `user.name` and `user.email`   | The identity file on the `data` volume ([devcontainer.md](./devcontainer.md#sign-in))          |
| A git credential helper while it attaches | `gh`'s helper, which `post-start.sh` re-applies on every start                                 |
| The host's SSH agent                      | None: git reaches GitHub over HTTPS through `gh`                                               |
| A browser helper for `gh auth login`      | `gh auth login` prints a device code to enter in a host browser                                |
| A rebuild command                         | None ([Rebuilding](#rebuilding))                                                               |
| The `vscode` block of `devcontainer.json` | [.zed/settings.json](../.zed/settings.json), and the `zed.extensions` list                     |

## Agents

Zed reads external agents only from the user settings file on the host, so nothing in the container
build can add them. Paste these once per machine into Zed's settings (`zed: open settings`):

```json
"agent_servers": {
  "Claude Code (prequel)": {
    "type": "custom",
    "command": "bash",
    "args": ["/workspaces/prequel/scripts/dev/agent-acp.sh", "claude"],
    "env": {}
  },
  "OpenCode (prequel)": {
    "type": "custom",
    "command": "bash",
    "args": ["/workspaces/prequel/scripts/dev/agent-acp.sh", "opencode"],
    "env": {}
  }
}
```

In a dev container project the agent runs inside the container, where the checkout, `pnpm` and the
sign-ins are. `agent-acp.sh` takes the same [model route](devcontainer.md#model-routes) a terminal
takes, the Cloudflare AI Gateway by default, before it starts the agent, so a thread needs no key
and no `env` of its own. It starts the workspace's pinned Claude adapter
(`@agentclientprotocol/claude-agent-acp`, kept current by Dependabot) or the image's OpenCode
(`opencode acp`). With no route, `/login` in a Claude thread signs in instead, onto the `claude`
volume. Zed's registry agents (`"claude-acp": { "type": "registry" }`) work too, but they are Zed's
versions and take no route.

Zed's own agent reads one instructions file, the first it finds in a fixed order. Point it at
[AGENTS.md](../AGENTS.md) at the start of a thread if it picked up another.

## Worktrees

Zed's worktree picker makes a tree beside the checkout, in `/workspaces/worktrees`. The image links
that path to `~/.local/share/prequel/worktrees`, on the `data` volume, so a picker-made tree
survives a rebuild. A picker tree starts on a detached HEAD: cut a branch before committing, and run
`pnpm run worktree:init` in it before anything else. **workspace: add folder to project** opens a
tree from inside the container; Open Folder browses the host.

## Rebuilding

Zed reconnects a project to the container it remembers and never rebuilds one. After a change to
`.devcontainer/`, or to pick up a new host `ANTHROPIC_API_KEY`:

1. Quit Zed.
2. From a host terminal in the repository:

   ```bash
   docker compose -f .devcontainer/docker-compose.yml rm -sf dev
   ```

3. Open the folder itself in Zed, not its recent-projects entry, and choose **Open in Container**.

Ports are published, and host environment variables read, only when the container is created. The
volumes stay, so no sign-in is lost.

## Troubleshooting

- **The status file is missing.** The container predates `container-start.sh`; rebuild it.
- **A terminal shows `pnpm: command not found` or no `node_modules`.** Provisioning is still running
  or failed: read `status` and `log` above.
- **An agent thread cannot find `claude` or `opencode`.** Both are on the image's `PATH`
  (`~/.local/bin`, `~/.opencode/bin`); OpenCode exists only once `post-create.sh` has installed it.

More: [devcontainer.md](./devcontainer.md), [troubleshooting.md](./troubleshooting.md).
