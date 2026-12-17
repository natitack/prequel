# prequel

A Cloudflare Workers starter where **a product is a manifest entry**, and where every convention is
enforced by a check rather than a reviewer's memory.

One API gateway fronts the products. Each declares its auth realm, D1 identity store, cookie
namespace, sign-in policy and route allow-list in
[`@workers/product-manifest`](packages/product-manifest/), and the auth wiring, gateway routing,
maintenance kill-switch, dev ports, deploy order and CI are derived from that declaration. The
example product is **Notes**: an invite-only notes app with passkeys and magic links.

## Quick start

1. **Open it in a dev container.** Open the folder in [Zed](docs/zed.md) (**Open in Container**) or
   VS Code (**Dev Containers: Reopen in Container**). The container installs Node, pnpm, the
   dependencies, the git hooks, Playwright's browser, Claude Code and OpenCode by itself
   ([docs/devcontainer.md](docs/devcontainer.md)).
2. **Sign in twice** ([details](docs/devcontainer.md#sign-in)):

   ```bash
   gh auth login          # GitHub, by device code
   pnpm run cf:login      # Cloudflare, by its OAuth callback
   pnpm run ai:key        # the agents' model: an Anthropic or OpenRouter key
   ```

   Claude Code and OpenCode then reach their model with that key, in terminals and in Zed's agent
   panel. An `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY` exported on the host wins over it, and a
   `claude` or `opencode` login serves when there is no key
   ([model routes](docs/devcontainer.md#model-routes)).

3. **Run it:**

   ```bash
   pnpm run dev
   ```

4. **Sign in** at <http://notes.localhost:1910> as `owner@example.com`. Locally wrangler simulates
   email: the dev console prints the path of a message file holding the magic link. Open
   the link, then register a passkey.

Local dev needs no Cloudflare account and no secrets manager: `pnpm run dev` generates each
worker's secrets into its gitignored `.dev.vars`, and D1 and KV run in Miniflare.

## Deploy (opt-in)

```bash
pnpm run deploy        # every worker to <name>.<your-subdomain>.workers.dev
```

It uses your `wrangler login`, provisions D1 and KV by name (no ids are committed), applies the
migrations, sets the secrets, deploys in dependency order and prints a single-use **owner bootstrap
link**: open it, and register a passkey. No email service is needed. `pnpm run deploy:ci` then stores
a Cloudflare token as GitHub secrets, so every push to `main` deploys.
[docs/deployment-guide.md](docs/deployment-guide.md) is the whole account, magic-link email included.

## What's inside

| Workspace                                               | What it is                                                                  |
| ------------------------------------------------------- | --------------------------------------------------------------------------- |
| [api-gateway-worker](workers/api-gateway-worker/)       | The auth boundary: Better Auth per realm, route-group gate, the only way in |
| [notes-worker](workers/notes-worker/)                   | The notes API over D1, with OpenAPI at `/docs`                              |
| [notes-app-worker](workers/notes-app-worker/)           | The Notes SPA (React) and its `/api` proxy                                  |
| [@workers/product-manifest](packages/product-manifest/) | The manifest, the registry, and the `gen:product` scaffolder                |
| [@workers/shared](packages/shared/)                     | Zod schemas, gateway-token auth, OpenAPI setup, env validation, logging     |
| [@workers/spa-host](packages/spa-host/)                 | The SPA worker: `/api` proxy, SPA fallback, maintenance gate, CSP           |
| [@workers/react-ui](packages/react-ui/)                 | Components on Base UI and the OKLCH theme engine                            |
| [@workers/client-runtime](packages/client-runtime/)     | The Better Auth browser client, sign-in and passkey UI                      |
| [@workers/client-config](packages/client-config/)       | The Vite and Vitest config every SPA shares                                 |
| [@workers/spa-e2e](packages/spa-e2e/)                   | Playwright and Gherkin kit: CSP fixture, auth mocks, screenshots            |
| [@workers/ui-inspector](packages/ui-inspector/)         | Dev-only alt-click from an element to its source                            |
| [@lab/ui](lab/ui/)                                      | The design lab: every component live at <http://localhost:5198>             |
| [scripts](scripts/)                                     | Oracles, generators, the dev stack and the deploy                           |

## How changes are verified

- **Executable oracles.** Every `*:check` script turns a convention into a failing command: wiring
  derived from the manifest, docs that resolve, comments in the present tense, workflow hardening,
  coverage floors. The pre-push hook runs the fast ones; CI runs them all
  ([docs/oracles.md](docs/oracles.md)).
- **TDD with coverage floors** in each workspace's vitest config
  ([docs/testing-conventions.md](docs/testing-conventions.md)).
- **CI** on GitHub-hosted runners, one required check, `CI Status Check`; Dependabot keeps
  dependencies current ([docs/CI_CD.md](docs/CI_CD.md), [docs/versions.md](docs/versions.md)).

## Working with agents

[AGENTS.md](AGENTS.md) is the guidance every harness reads (`CLAUDE.md` imports it). Skills live in
[.agents/skills](.agents/skills/), the repository's own MCP server exposes the oracles and tests, and
a small guard refuses the moves an agent should never make
([docs/agent-safety.md](docs/agent-safety.md)). Agents work in their own worktrees
([docs/multi-agent-workflow.md](docs/multi-agent-workflow.md)).

## Documentation

[docs/README.md](docs/README.md) indexes everything. Start with [AGENTS.md](AGENTS.md) for the
rules, [adding-a-product.md](docs/adding-a-product.md) for the next product, and
[troubleshooting.md](docs/troubleshooting.md) when something breaks.

## Contributing

Open an issue first for anything larger than a fix
([git-workflow-guide.md](docs/git-workflow-guide.md#issue-lifecycle)), work on a branch, and open a
pull request that passes `CI Status Check`. Report a vulnerability privately: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE).
