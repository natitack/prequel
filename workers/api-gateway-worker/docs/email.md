# Auth email (Cloudflare Email Sending)

Every email this platform sends is auth email: **magic links**, **email OTP** codes and **realm
invitations**. All of them leave from this worker through the Cloudflare Email Sending `send_email`
binding, which authenticates itself against the account, so **there is no API key anywhere in this
path**.

**Email is opt-in when deployed and simulated locally.** The base `wrangler.toml` declares the
`EMAIL` binding, which `wrangler dev` simulates: nothing is sent, and wrangler writes each message to
a file and logs its path, so a local magic link is read from the dev console. Bindings are not
inherited by `[env.*]`, so a deployed gateway has no binding until you add one; the steps are in
[deployment-guide.md](../../../docs/deployment-guide.md#email). Without a binding and a sender,
email sign-in answers 503 to everyone, an invitation is still created and answers `emailed: false`, and the owner
signs in by passkey or the deploy's bootstrap link instead.

## How it is wired

| Piece            | Where                                                               |
| ---------------- | ------------------------------------------------------------------- |
| The binding      | `[[send_email]] name = "EMAIL"`: base block locally, opt-in per env |
| The transport    | [`src/email.ts`](../src/email.ts)                                   |
| The call sites   | `src/auth.ts` (magic link, OTP) and `src/routes/invitations.ts`     |
| The From address | `EMAIL_FROM`, or a product's `auth.email.fromEnvVar`                |

The sending domain is an account-level resource, so the binding carries no id.

## Onboarding a sending domain

Onboard a domain whose DNS is on Cloudflare from the dashboard's **Email** section. Onboarding
writes, and then **permanently locks**, an MX, an SPF, a DKIM and a DMARC record on a `cf-bounce`
subdomain and `_dmarc`, and propagation takes minutes. Before onboarding:

- **The DMARC policy is `p=reject`.** Anything else sending from that domain (a mail provider, a
  newsletter tool) is rejected unless it is SPF/DKIM-aligned, so onboard a dedicated subdomain.
- **Sending records cannot be unlocked.** Only Email _Routing_ records can.

Until a domain is onboarded, the account can send only to verified destination addresses; auth
email needs to reach anyone, so onboarding is required. The daily quota is account-specific and
grows with sending history: read it from the Cloudflare API before relying on it.

## Tests

The test pool's miniflare creates the binding but does not implement the outbound builder, and a
test cannot replace the worker's own `env.EMAIL` from outside `exports.default.fetch`. So a test
that asserts on a sent message hands the worker an env with a capturing fake binding: through
`createAuth(env, …)` in `test/multi-origin-auth.test.ts`, through `worker.fetch(request, env, ctx)`
in `test/routes/invitations.test.ts`, and directly in `test/email.test.ts`. Only a real send to a
real inbox proves delivery.

## Delivery troubleshooting

- **Activity log** (dashboard): per-message status and raw source. The `messageId` from the send is
  the join key; the invitation route logs it as `invite_email_sent`.
- **A failed sign-in send** answers 200 like any other and logs `auth_email_send_failed` with the
  binding's `code`.
- **Bounces and complaints** are available as Queue events. Nothing here consumes them.

Errors thrown by the binding carry a string `.code`. The ones worth recognising:
`E_SENDER_NOT_VERIFIED` (the From domain is not onboarded, the likely failure right after enabling
email), `E_RECIPIENT_SUPPRESSED` (previously hard-bounced or complained), `E_RATE_LIMIT_EXCEEDED`
and `E_DAILY_LIMIT_EXCEEDED`.

## Known limits

Cloudflare Email Sending has no open or click tracking, scheduled sends, batch endpoint,
idempotency keys or dedicated IPs. None matters for auth mail, with one caveat: without idempotency
keys a retried send can deliver a duplicate magic link, and nothing here retries a send.
