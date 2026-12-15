---
name: lookup-docs
description: >-
  Fetch external library documentation using llms.txt files and LLM-friendly
  resources. Knows which libraries are used where in the monorepo.
  Trigger: "look up docs", "check the docs for", "reference the docs",
  "docs for hono", "docs for tanstack", "cloudflare workers docs", "d1 docs",
  "better auth docs", "tailwind docs", "vite docs", "vitest docs",
  "zod docs", "docs for katex", "docs for playwright", "docs for playwright-bdd",
  "docs for testing library", "docs for base ui", "docs for lucide", "docs for react",
  "docs for wrangler", "docs for turborepo", "docs for pnpm",
  "docs for eslint", "docs for prettier", "docs for knip".
allowed-tools: WebFetch, Read, Grep, Glob
---

# Lookup Docs

Fetch current documentation for the project's dependencies, through their llms.txt endpoints where
they publish one.

## Registry

### Frameworks and core libraries

| Library             | Index (llms.txt)                           | Full docs                                       | Fallback                                                              | Used in                      |
| ------------------- | ------------------------------------------ | ----------------------------------------------- | --------------------------------------------------------------------- | ---------------------------- |
| Hono                | https://hono.dev/llms.txt                  | https://hono.dev/llms-full.txt                  | —                                                                     | Every worker, shared         |
| @hono/zod-openapi   | —                                          | —                                               | https://github.com/honojs/middleware/tree/main/packages/zod-openapi   | shared                       |
| @hono/zod-validator | —                                          | —                                               | https://github.com/honojs/middleware/tree/main/packages/zod-validator | Every worker                 |
| Cloudflare Workers  | https://developers.cloudflare.com/llms.txt | https://developers.cloudflare.com/llms-full.txt | —                                                                     | Every worker                 |
| D1                  | —                                          | —                                               | https://developers.cloudflare.com/d1/                                 | api-gateway, notes-worker    |
| Wrangler            | —                                          | —                                               | https://developers.cloudflare.com/workers/wrangler/                   | Every worker, deploy scripts |
| React 19            | —                                          | —                                               | https://react.dev                                                     | notes-app, react-ui, lab     |
| Vite                | https://vite.dev/llms.txt                  | https://vite.dev/llms-full.txt                  | —                                                                     | notes-app, lab               |
| Zod                 | https://zod.dev/llms.txt                   | https://zod.dev/llms-full.txt                   | https://zod.dev                                                       | Every worker, shared         |

### Frontend and UI

| Library                 | Index (llms.txt)              | Full docs                         | Fallback                                       | Used in                             |
| ----------------------- | ----------------------------- | --------------------------------- | ---------------------------------------------- | ----------------------------------- |
| Base UI                 | https://base-ui.com/llms.txt  | https://base-ui.com/llms-full.txt | https://base-ui.com                            | react-ui                            |
| TanStack (Router/Query) | https://tanstack.com/llms.txt | —                                 | —                                              | notes-app, client-runtime, react-ui |
| Tailwind CSS v4         | —                             | —                                 | https://tailwindcss.com/docs                   | notes-app, react-ui, lab            |
| Lucide React            | —                             | —                                 | https://lucide.dev/guide/packages/lucide-react | react-ui, notes-app                 |
| KaTeX                   | —                             | —                                 | https://katex.org/docs/api                     | react-ui                            |

### Auth and API

| Library              | Index (llms.txt)                     | Full docs | Fallback                                         | Used in                                |
| -------------------- | ------------------------------------ | --------- | ------------------------------------------------ | -------------------------------------- |
| Better Auth          | https://www.better-auth.com/llms.txt | —         | —                                                | api-gateway, client-runtime, notes-app |
| @better-auth/passkey | —                                    | —         | https://www.better-auth.com/docs/plugins/passkey | api-gateway, client-runtime, notes-app |
| SimpleWebAuthn       | —                                    | —         | https://simplewebauthn.dev/docs                  | api-gateway (transitive)               |
| Scalar (API docs UI) | —                                    | —         | https://github.com/scalar/scalar                 | shared                                 |
| hono-rate-limiter    | —                                    | —         | https://github.com/rhinobase/hono-rate-limiter   | api-gateway, shared                    |

### Testing

| Library                   | Index (llms.txt)            | Full docs                        | Fallback                                                              | Used in                             |
| ------------------------- | --------------------------- | -------------------------------- | --------------------------------------------------------------------- | ----------------------------------- |
| Vitest                    | https://vitest.dev/llms.txt | https://vitest.dev/llms-full.txt | —                                                                     | Every workspace with tests          |
| @cloudflare/vitest-plugin | —                           | —                                | https://developers.cloudflare.com/workers/testing/vitest-integration/ | Every worker                        |
| Testing Library (React)   | —                           | —                                | https://testing-library.com/docs/react-testing-library/intro          | react-ui, client-runtime, notes-app |
| Playwright                | —                           | —                                | https://playwright.dev/docs/intro                                     | spa-e2e, screenshot harnesses, lab  |
| playwright-bdd            | —                           | —                                | https://vitalets.github.io/playwright-bdd/                            | spa-e2e (Gherkin suites)            |

### Build, lint and tooling

| Library           | Index (llms.txt) | Full docs | Fallback                                          | Used in |
| ----------------- | ---------------- | --------- | ------------------------------------------------- | ------- |
| pnpm              | —                | —         | https://pnpm.io                                   | Root    |
| Turborepo         | —                | —         | https://turborepo.dev/docs                        | Root    |
| ESLint            | —                | —         | https://eslint.org/docs/latest                    | Root    |
| typescript-eslint | —                | —         | https://typescript-eslint.io                      | Root    |
| Prettier          | —                | —         | https://prettier.io/docs/en/                      | Root    |
| Knip              | —                | —         | https://knip.dev                                  | Root    |
| Syncpack          | —                | —         | https://jamiemason.github.io/syncpack/            | Root    |
| Husky             | —                | —         | https://typicode.github.io/husky/                 | Root    |
| lint-staged       | —                | —         | https://github.com/lint-staged/lint-staged#readme | Root    |

## Workflow

1. **Identify the library.** Match the request to a row. If it is not listed, check the `package.json`
   files or imports of the relevant workspace, and add a row for a new dependency.
2. **With an llms.txt:** fetch the index first (it is small and links sections), then only the
   sections the question needs. Fetch the full docs only when asked for everything or when the index
   lacks detail.
3. **Without one:** fetch the fallback URL and navigate to the specific page. If nothing useful comes
   back, answer from training knowledge, say so, and give the URL.
4. **Present with context:** say which workspaces it applies to, cross-reference AGENTS.md and the
   workspace README, and summarize rather than paste.

## Token management

- Start with the index, never llms-full.txt.
- Cloudflare's docs are enormous: fetch only the product page needed (Workers, D1, KV).
- Extract the API signatures, patterns and examples the question needs.

## When to use another source

| Need                                 | Source                                             |
| ------------------------------------ | -------------------------------------------------- |
| How does library X work?             | This skill                                         |
| How does this project use X?         | AGENTS.md, then the workspace README               |
| What does the shared package export? | `packages/shared/README.md`                        |
| Browser debugging, E2E               | `playwright-runtime-debug`, `playwright-e2e-tests` |

Sibling skills: [.agents/README.md](../../README.md#skills).
