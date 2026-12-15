# Documentation Index

Every document in the repository, by task. [AGENTS.md](/AGENTS.md) holds the project-wide rules;
each workspace's own `README.md` holds what is true of that workspace.

## Root

| File                                     | Purpose                                                      |
| ---------------------------------------- | ------------------------------------------------------------ |
| [/README.md](/README.md)                 | What prequel is, the quick start, what is inside             |
| [/AGENTS.md](/AGENTS.md)                 | Project-wide rules, anti-patterns, commands, the oracle list |
| [/SECURITY.md](/SECURITY.md)             | Reporting a vulnerability, and the security model            |
| [/.agents/README.md](/.agents/README.md) | Where skills live, and the `.claude/` stub bridge            |

## "I need to..."

| Task                              | Read first                                                             | Then read                                                                      |
| --------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Set up my environment             | [devcontainer.md](./devcontainer.md)                                   | [zed.md](./zed.md)                                                             |
| Create a new worker               | [creating-new-workers.md](./creating-new-workers.md)                   | [/workers/README.md](/workers/README.md)                                       |
| Add a product                     | [adding-a-product.md](./adding-a-product.md)                           | [/packages/product-manifest/README.md](/packages/product-manifest/README.md)   |
| Add a shared utility              | [/packages/README.md](/packages/README.md)                             | [/packages/shared/README.md](/packages/shared/README.md)                       |
| Work on UI, theming or components | [/packages/react-ui/docs/README.md](/packages/react-ui/docs/README.md) | [/lab/ui/README.md](/lab/ui/README.md)                                         |
| Understand authentication         | [/SECURITY.md](/SECURITY.md)                                           | [/workers/api-gateway-worker/README.md](/workers/api-gateway-worker/README.md) |
| Send or debug auth email          | [deployment-guide.md](./deployment-guide.md#email)                     | [email.md](/workers/api-gateway-worker/docs/email.md)                          |
| Deploy                            | [deployment-guide.md](./deployment-guide.md)                           | [CI_CD.md](./CI_CD.md)                                                         |
| Update dependencies or a pin      | [versions.md](./versions.md)                                           | [update skill](/.agents/skills/update/SKILL.md)                                |
| Manage D1 migrations              | [d1-migrations.md](./d1-migrations.md)                                 | -                                                                              |
| Configure KV namespaces           | [kv-namespace-setup.md](./kv-namespace-setup.md)                       | -                                                                              |
| Write or fix a test               | [testing-conventions.md](./testing-conventions.md)                     | Worker-specific README                                                         |
| Understand an oracle              | [oracles.md](./oracles.md)                                             | [/AGENTS.md](/AGENTS.md#executable-oracles)                                    |
| Understand the push gate          | [pre-push-gate.md](./pre-push-gate.md)                                 | [eslint-configuration.md](./eslint-configuration.md)                           |
| Write a code comment              | [code-comments.md](./code-comments.md)                                 | -                                                                              |
| Use git, branches, PRs, issues    | [git-workflow-guide.md](./git-workflow-guide.md)                       | -                                                                              |
| Work alongside other agents       | [multi-agent-workflow.md](./multi-agent-workflow.md)                   | [agent-safety.md](./agent-safety.md)                                           |
| Keep a secret out of context      | [context-exclusion.md](./context-exclusion.md)                         | [agent-safety.md](./agent-safety.md)                                           |
| Debug a failing request or deploy | [troubleshooting.md](./troubleshooting.md)                             | Worker-specific README                                                         |

## Workspaces

| Workspace                                                         | What it is                                        |
| ----------------------------------------------------------------- | ------------------------------------------------- |
| [api-gateway-worker](/workers/api-gateway-worker/README.md)       | Auth boundary and router to backends              |
| [notes-worker](/workers/notes-worker/README.md)                   | The notes API over D1                             |
| [notes-app-worker](/workers/notes-app-worker/README.md)           | The Notes SPA                                     |
| [@workers/shared](/packages/shared/README.md)                     | Schemas, gateway-token auth, OpenAPI, logging     |
| [@workers/product-manifest](/packages/product-manifest/README.md) | The product manifest and the scaffolder           |
| [@workers/spa-host](/packages/spa-host/README.md)                 | The SPA worker: proxy, fallback, maintenance, CSP |
| [@workers/react-ui](/packages/react-ui/README.md)                 | Components and the theme engine                   |
| [@workers/client-runtime](/packages/client-runtime/README.md)     | The browser auth client and sign-in UI            |
| [@workers/client-config](/packages/client-config/README.md)       | Shared Vite and Vitest config                     |
| [@workers/spa-e2e](/packages/spa-e2e/README.md)                   | Playwright and Gherkin kit                        |
| [@workers/ui-inspector](/packages/ui-inspector/README.md)         | Alt-click from an element to its source           |
| [@lab/ui](/lab/ui/README.md)                                      | The design lab                                    |
| [@scripts/toolkit](/scripts/README.md)                            | Oracles, generators, dev stack, deploy            |

## Repository-wide docs

| Document                                             | Purpose                                                    |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| [agent-safety.md](./agent-safety.md)                 | The deny-only guard around coding agents                   |
| [CI_CD.md](./CI_CD.md)                               | CI jobs, the required check, Dependabot, deploy on push    |
| [code-comments.md](./code-comments.md)               | What a comment may say                                     |
| [context-exclusion.md](./context-exclusion.md)       | `.gitignore` as the one exclusion list; secrets never read |
| [deployment-guide.md](./deployment-guide.md)         | `pnpm run deploy`, first sign-in, email, maintenance       |
| [devcontainer.md](./devcontainer.md)                 | The dev container and its sign-ins                         |
| [eslint-configuration.md](./eslint-configuration.md) | The lint rules and why lint is CI-only                     |
| [oracles.md](./oracles.md)                           | Every executable oracle: what it catches and how to fix it |
| [pre-push-gate.md](./pre-push-gate.md)               | What the git hooks run, and what is left to CI             |
| [versions.md](./versions.md)                         | Toolchain pins and the update policy                       |
| [zed.md](./zed.md)                                   | The dev container from Zed                                 |
