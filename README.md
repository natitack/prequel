# prequel

**Ship production Cloudflare Workers apps in minutes, not weeks.**

`prequel` is a batteries-included, agent-ready full-stack monorepo template built for speed without
cutting corners. Define a product once in [`@workers/product-manifest`](packages/product-manifest/)
and everything else — zero-trust authentication, isolated D1 databases, passkeys, gateway routing,
strict CSP, dev ports, and CI/CD — snaps into place automatically, guarded by 40+ executable checks.
**Notes** (an invite-only notes app with passkeys and magic links) ships ready to run as your
starting blueprint.

## Why prequel?

- **One manifest, zero config drift.** Adding a product is a single scaffold (`pnpm run gen:product`)
  plus a wiring oracle (`check:product-wiring`) that names anything still missing.
- **Zero-trust multi-product boundary.** Only SPA hosts are public; the API gateway and backend
  workers run with `workers_dev = false` and `preview_urls = false`, reachable strictly over
  service bindings with constant-time gateway tokens and per-realm Better Auth D1 stores
  ([SECURITY.md](SECURITY.md)).
- **40+ executable oracles.** Conventions are failing commands, not tribal knowledge — wiring,
  migrations, workflow hardening, design tokens, coverage floors, doc links, and comment rules
  ([docs/oracles.md](docs/oracles.md)).
- **Agent-first dev container.** Prebuilt on GHCR (`ghcr.io/natitack/prequel-dev:latest`) for
  [Zed](docs/zed.md) and VS Code with Claude Code, OpenCode, shared sign-in volumes, per-harness
  API key routing, an MCP oracle server, and a safety guard.

## Architecture

```text
Browser ──HTTPS + host-only cookie──▶ <product>-app-worker   (SPA host; the only public origin)
                                            │ service binding API_GATEWAY (stamps X-Forwarded-Host)
                                            ▼
                                      api-gateway-worker     (no public origin; Better Auth per realm,
                                            │                 route-group gate, CSRF, rate limits)
                                            │ service binding + X-Gateway-Secret + X-User-Context
                                            ▼
                                      <backend>-worker       (no public origin; Hono + Zod + OpenAPI)
                                            │
                                            ▼
                                         D1 / KV             (provisioned by name; zero committed IDs)
```

## Start a project from prequel

### Option A — Use as a GitHub template (recommended for new projects & take-homes)

```bash
gh repo create my-app --template natitack/prequel --private --clone
cd my-app
pnpm run project:init -- --slug my-app --port-offset 10
```

`project:init` rebrands the package and dev container, shifts all three host-published ports so
containers run side by side, and sets `PROJECT_PREFIX` to isolate your Cloudflare workers and D1
databases on a shared account. Add `--interview` on short-lived repos to remove nightly cron and
Dependabot workflows.

### Option B — Shared-history clone (for long-lived repos tracking upstream updates)

```bash
git clone --origin prequel https://github.com/natitack/prequel.git my-app
cd my-app
gh repo create my-app --private --source=. --remote=origin --push
pnpm run project:init -- --slug my-app --port-offset 20
```

Pull future template improvements anytime with `git fetch prequel && git merge prequel/main`.

## Quick start

1. **Open in the dev container.** Open the folder in [Zed](docs/zed.md) (**Open in Container**) or
   VS Code (**Dev Containers: Reopen in Container**). Compose pulls the prebuilt GHCR image and
   provisions dependencies, git hooks, Playwright Chromium, and OpenCode automatically
   ([docs/devcontainer.md](docs/devcontainer.md)).

2. **Sign in once per machine** ([details](docs/devcontainer.md#sign-in)). Auth and caches live on
   shared `prequel-shared-*` Docker volumes, so every project you spawn reuses them:

   ```bash
   gh auth login                                # GitHub CLI (device code)
   pnpm run cf:login                            # Cloudflare (opt-in, for deploys)
   pnpm run ai:key                              # Anthropic or OpenRouter key for agents
   pnpm run ai:key -- openrouter --for opencode # optional: separate route per harness
   ```

   Host `ANTHROPIC_API_KEY` / `OPENROUTER_API_KEY` variables and native `claude` / `opencode`
   logins also work ([model routes](docs/devcontainer.md#model-routes)).

3. **Start the local stack:**

   ```bash
   pnpm run dev
   ```

4. **Sign in** at <http://notes.localhost:1910> (or your shifted port) as `owner@example.com`.
   Wrangler simulates email locally and logs the message file path containing the magic link; open
   it and register a passkey.

Local development requires no Cloudflare account or external secrets manager: `pnpm run dev`
generates per-worker `.dev.vars` files and runs D1 and KV in Miniflare.

## Add a product & deploy

```bash
pnpm run gen:product -- --id atlas --name "Atlas"   # scaffold manifest entry + SPA worker
pnpm run deploy                                     # opt-in deploy to *.workers.dev
pnpm run deploy:ci                                  # arm auto-deploy on push to main
```

`pnpm run deploy` provisions missing D1 databases and KV namespaces by name (no resource IDs are
committed), runs migrations, sets shared secrets, deploys workers in topological order, and prints
a single-use **owner bootstrap link** so you can register a passkey without configuring email first.
See [docs/adding-a-product.md](docs/adding-a-product.md) and
[docs/deployment-guide.md](docs/deployment-guide.md).

## What's inside

| Workspace                                               | Role                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------- |
| [api-gateway-worker](workers/api-gateway-worker/)       | Auth boundary: Better Auth per realm, route-group gate, CSRF & limits   |
| [notes-worker](workers/notes-worker/)                   | Reference Hono + D1 API with OpenAPI (`/openapi.json`, `/docs`)         |
| [notes-app-worker](workers/notes-app-worker/)           | Reference React 19 SPA and `/api` proxy                                 |
| [@workers/product-manifest](packages/product-manifest/) | Declarative product registry, `PROJECT_PREFIX`, and `gen:product`       |
| [@workers/shared](packages/shared/)                     | Zod schemas, gateway-token auth, OpenAPI helpers, env validator, logger |
| [@workers/spa-host](packages/spa-host/)                 | Shared SPA worker: `/api` proxy, fallback, maintenance gate, strict CSP |
| [@workers/react-ui](packages/react-ui/)                 | Base UI component library and OKLCH theme engine                        |
| [@workers/client-runtime](packages/client-runtime/)     | Better Auth browser client, `<SignIn>`, and passkey management UI       |
| [@workers/client-config](packages/client-config/)       | Shared Vite and Vitest configs for SPA workers                          |
| [@workers/spa-e2e](packages/spa-e2e/)                   | Playwright + Gherkin (`playwright-bdd`) fixtures and screenshot harness |
| [@workers/ui-inspector](packages/ui-inspector/)         | Dev-only Alt+click from DOM elements to source locations                |
| [@lab/ui](lab/ui/)                                      | Live component design lab at <http://localhost:5198>                    |
| [scripts](scripts/)                                     | Oracles, generators, `project:init`, dev stack, worktrees, and deploy   |

**Stack:** Hono · Zod · Better Auth · Cloudflare Workers / D1 / KV · React 19 · Vite · Tailwind 4 ·
Vitest · Playwright (Gherkin) · Turborepo · pnpm · ESLint (type-aware) · Prettier · Knip · gitleaks.

## Verification & agent workflow

- **Oracles & CI:** Fast diff-gated oracles run on push; CI runs the full suite, coverage floors,
  E2E, gitleaks, knip, and bundle-size checks under one required check, `CI Status Check`
  ([docs/CI_CD.md](docs/CI_CD.md), [docs/testing-conventions.md](docs/testing-conventions.md),
  [docs/versions.md](docs/versions.md)).
- **AI agents:** [AGENTS.md](AGENTS.md) is the canonical rulebook (`CLAUDE.md` imports it). Reusable
  skills live in [.agents/skills](.agents/skills/), the repo MCP server exposes oracles and tests,
  a deny-only guard blocks unsafe commands ([docs/agent-safety.md](docs/agent-safety.md)), and
  multi-agent sessions isolate in sibling worktrees
  ([docs/multi-agent-workflow.md](docs/multi-agent-workflow.md)).

## Documentation

Browse the full index in [docs/README.md](docs/README.md), start with [AGENTS.md](AGENTS.md) for
conventions, or check [docs/troubleshooting.md](docs/troubleshooting.md) when something breaks.

## Contributing & security

Open an issue first for non-trivial changes
([issue lifecycle](docs/git-workflow-guide.md#issue-lifecycle)), work on a feature branch, and open
a pull request passing `CI Status Check`. Report security vulnerabilities privately via GitHub
Security Advisories — see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE).
