# Security

## Reporting a vulnerability

Report a vulnerability privately through GitHub: the repository's **Security** tab, then **Report a
vulnerability** (a private security advisory). Do not open a public issue for one. Include what is
affected, how to reproduce it, and what an attacker gains. A fork deployed from this template is its
owner's to secure; report a flaw in the template itself here.

## The model

Layered and zero-trust: every hop re-checks who is calling.

```
Browser ──HTTPS, cookie──▶ notes-app-worker (SPA host, the only public origin)
                              │ service binding API_GATEWAY, X-Forwarded-Host stamped
                              ▼
                           api-gateway-worker (no public origin)
                              │ route-group gate, Better Auth session for the realm,
                              │ CORS, CSRF, rate limiting
                              │ service binding NOTES_WORKER + gateway token
                              ▼
                           notes-worker (no public origin) ──▶ D1 notes-db
```

| Control                     | Where                                                          |
| --------------------------- | -------------------------------------------------------------- |
| Gateway token               | `requireServiceAuth`, `callServiceBinding` (`@workers/shared`) |
| One auth database per realm | `AUTH_DB_<REALM>` on api-gateway-worker                        |
| Host-only cookies           | `cookieStrategy: 'host-only'` in the product manifest          |
| Content Security Policy     | `@workers/spa-host`, `spa-headers:check`                       |
| Invite-only sign-in         | `auth.signIn` in the manifest; the gateway's sign-in guard     |
| No committed secrets        | `.gitignore`, gitleaks in pre-commit, `secrets:check`          |

## Service-to-service authentication

Every call from the gateway to a backend carries a shared secret, compared in constant time:

```
X-Gateway-Secret: <GATEWAY_SECRET>
X-Gateway-Worker-Id: <caller's WORKER_ID>
X-User-Context: <base64 JSON: userId, email, authenticatedAt>   (optional)
```

`callServiceBinding` from `@workers/shared` sets these headers; `requireServiceAuth` checks them. A
missing secret is `403`, a wrong one `401`. `X-User-Context` is schema-validated and fails closed: a
header that is present but malformed is `401`, never an anonymous request. The shared package can
also verify an optional Ed25519 signature over the context (`identity-signing.ts`); an unsigned call
is accepted, so the secret is what the trust rests on.

### `X-Gateway-Secret` in Workers Logs

Every worker enables Workers Logs, which captures request headers. The header name is indexed but
its value is not stored: Cloudflare writes `REDACTED` for any header whose name contains `secret`,
`token`, `key`, `auth` or `jwt`. Never log the value yourself.

### Network isolation

**Backends have no public origin.** A worker is off the internet only when both `workers_dev` and
`preview_urls` are `false`, and both are wrangler-inheritable keys, so every deployed `[env.*]` block
states them; `check:product-wiring` fails a block that omits one. Only a service binding reaches
api-gateway-worker or notes-worker, and only the SPA host sets `X-Forwarded-Host`: it strips any the
browser sent, which is what lets the gateway trust it to pick the product. A host that names no
product is refused with `421 unknown_product`.

## User authentication

Better Auth, one instance per realm, each over its own D1 (`AUTH_DB_<REALM>`), with the realm as its
cookie prefix, so an account in one realm does not exist in another. Notes signs in with a passkey
or a magic link.

**Sign-in is invite-only.** The manifest schema accepts only `allowlist` and `invite-only`, both
naming an owner variable (`NOTES_OWNER_EMAILS`). The gateway installs the sign-in guard on every
realm: an address that is neither an owner nor invited cannot sign in or register, and it gets the
same answer as one that can, so the form does not reveal who has an account. An unset owner variable
fails closed. With no email service every address is refused alike, and a send runs after the response,
so neither an error nor its timing tells them apart. The policy is checked again, uncached, whenever
Better Auth creates a session, so a revoked invitee's passkey or unused link opens nothing; revoking
ends their sessions, with up to five minutes left on a cached cookie. The first owner signs in on a deployment through a single-use bootstrap link
([deployment-guide.md](docs/deployment-guide.md#first-sign-in)); only the token's SHA-256 is stored,
and it is spent on use.

**Sessions:**

- stored in the realm's D1, the cookie signed with `BETTER_AUTH_SECRET`;
- `HttpOnly`, `SameSite=Lax`, `Secure` outside local dev;
- host-only: deployed, the cookie is `__Host-<realm>.*`, which a browser refuses to accept with a
  `Domain`, so no sibling host can set a cookie the app reads. workers.dev is on the Public Suffix
  List, which is why the passkey rpID is the full host;
- CSRF: `SameSite=Lax`, and every state-changing request also needs `X-Requested-With`, which a
  cross-origin page cannot send without a CORS preflight the gateway refuses.

## Content Security Policy

The SPA host emits a CSP built by `spaSecurityHeaders()` in `@workers/spa-host`, enforcing for Notes
(`SPA_ENFORCE_CSP`). The same constants generate each SPA's `public/_headers`, which is what puts
the headers on asset-served responses, and `pnpm run spa-headers:check` fails a push where the two
disagree.

## Secrets

- Never committed. Locally, `pnpm run dev` generates each worker's secrets into its gitignored
  `.dev.vars`. Deployed, `pnpm run deploy` generates and sets each worker's `[secrets] required`
  names that are missing ([deployment-guide.md](docs/deployment-guide.md)).
- pre-commit runs gitleaks over the staged changes (`.gitleaks.toml`), and `secrets:check` fails a
  secret the manifest requires that the local gateway is never handed.
- `E2E_TEST_SECRET` and `DEBUG_AUTH_TOKEN` arm test-login and debug mode only where `ENVIRONMENT` is
  `local` or `staging`.
- CI holds `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repository secrets, set by
  `pnpm run deploy:ci`, and only the deploy workflow on `main` reads them
  ([CI_CD.md](docs/CI_CD.md)).
- Rotate a secret with `wrangler secret put <NAME> --env production` on every worker that requires
  it; `GATEWAY_SECRET` must hold the same value on each.

## Coding agents

Claude Code and OpenCode run behind a small deny-only guard that refuses secret reads, `--no-verify`,
force pushes, pushes to `main` and destructive wrangler. It is a tripwire for a persuaded agent, not
a sandbox: the agent runs as your user. Every prequel-derived dev container also mounts the same
sign-ins ([volumes](docs/devcontainer.md#what-survives-a-rebuild)), so never open an untrusted fork
or pull request in one. [docs/agent-safety.md](docs/agent-safety.md) has the rules.

## Testing

A test sets `GATEWAY_SECRET: TEST_GATEWAY_SECRET` from `@workers/shared`: a bare request to a
protected route answers `403`, and `createGatewayTestRequest(url)` answers `200`
([authentication-api.md](packages/shared/docs/authentication-api.md)).

## Further reading

- [api-gateway-worker README](workers/api-gateway-worker/README.md): realms, route groups, product
  resolution
- [Cloudflare Workers security](https://developers.cloudflare.com/workers/platform/security/) ·
  [Better Auth](https://www.better-auth.com/) ·
  [OWASP API Security Top 10](https://owasp.org/www-project-api-security/)
