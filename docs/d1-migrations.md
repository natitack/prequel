# D1 Database Migrations

Managing the migrations of every worker with a D1 database.

## Overview

| Worker                 | Binding           | Stores                                                         |
| ---------------------- | ----------------- | -------------------------------------------------------------- |
| **api-gateway-worker** | `AUTH_DB_<REALM>` | Better Auth identities and invitations, one database per realm |
| **notes-worker**       | `NOTES_DB`        | Notes, one row per note, scoped by `user_id`                   |

The api-gateway row is the one to be careful with: it is one database per auth realm
(`AUTH_DB_NOTES` for the notes realm), resolved by `authDbBindingName(realm)`, and every realm applies the same
append-only `workers/api-gateway-worker/migrations/`. A migration applied to one realm alone leaves
the others behind; the scripts below apply every realm together.

Local, staging and production each track their own applied state in D1's `d1_migrations` table.

```
Push               → validate-migrations.sh: file names, destructive SQL acknowledged
pnpm run deploy    → every worker's migrations applied remotely → workers deployed in order
```

No database id is committed. Each `[[d1_databases]]` block names its `binding`, `database_name` and
`migrations_dir`; `wrangler deploy` creates the database on first deploy and binds it by name.

---

## Quick reference

```bash
pnpm run db:migrate:local                     # local: every worker's migrations
node scripts/db/migrate-local.mjs --verify    # spawns nothing; exit 1 if a local D1 is unmigrated
node scripts/db/migrate-local.mjs --force     # ignore the stamps below and apply everything
pnpm run reset:local                          # wipe local D1 and KV, then migrate again
pnpm run deploy                               # remote: migrations, then the deploy
```

**`wrangler dev` does not apply migrations; `pnpm run dev` does.** `scripts/dev/dev-start.sh` runs
`scripts/db/migrate-local.mjs` before any worker starts, for every worker that owns a local
database, and each owning worker's own `dev` script does the same for itself, so
`pnpm --filter notes-worker run dev` is safe on its own. `check:product-wiring` fails a worker that
owns a database and declares no `db:migrate:local`.

### Why the local path costs nothing when nothing changed

`wrangler d1 migrations apply` is itself a diff of the ledger against the files, and finding that
the difference is empty costs a whole wrangler process. So `migrate-local.mjs` hashes each worker's
migrations directory (file names and contents, plus the installed wrangler version) and stamps the
result at `workers/<dir>/.wrangler/state/migrate-local.json`. A target whose stamp matches, and
whose local files exist, is skipped without spawning anything. The stamp lives inside
`.wrangler/state`, so `reset:local` deletes it together with the data it describes.

`--verify` is what `reset:local` checks its own work with: `migrations apply` no-ops against an
empty database whose ledger happens to be full, which is exactly what a failed reset leaves.

Remote databases get no such shortcut: another deploy may have migrated them since, so
`pnpm run deploy` asks wrangler to apply each worker's migrations remotely, every time, just before
deploying that worker. A database the deploy itself creates is migrated right after it.

### Rolling back

D1 Time Travel restores a database to any point in the last 30 days. A migration that fails stops
the deploy at that worker: the workers before it in the order are deployed, it and the rest are not.
Restore the database if the migration changed anything, fix it, and deploy again; every step is
idempotent, so a re-run finishes the rest.

```bash
pnpm exec wrangler d1 time-travel info <database> --env production -c workers/<worker>/wrangler.toml
pnpm exec wrangler d1 time-travel restore <database> --env production \
  -c workers/<worker>/wrangler.toml --timestamp "<before the failure>"
```

---

## Writing a migration

1. Add `NNNN_description.sql` to the worker's `migrations/`: the next number, snake_case.
2. Use `IF NOT EXISTS` on `CREATE TABLE` and `CREATE INDEX`, one logical change per file, with a
   comment saying why. D1 has no transactional DDL.
3. Index for the query that reads it, as `workers/notes-worker/migrations/0001_notes.sql` indexes
   `(user_id, updated_at DESC)` for the list.
4. Mark destructive SQL with a `-- DESTRUCTIVE:` acknowledgement, or
   `bash scripts/oracles/validate-migrations.sh` fails it. A table rebuilt by create, copy, drop and
   rename must recreate its indexes (`pnpm run migration-indexes:check`).
5. Run the worker's tests. Each worker's `test/setup.ts` loads every `migrations/*.sql` with
   `import.meta.glob`, so the suite runs against the new schema with no registration.

Never edit a migration that has been deployed: the ledger records its name, so the change never
runs anywhere it already ran. Add a new one.

| Error                          | Fix                                            |
| ------------------------------ | ---------------------------------------------- |
| "Invalid migration file name"  | `NNNN_description.sql`                         |
| "Table already exists"         | `CREATE TABLE IF NOT EXISTS`                   |
| "No such table: d1_migrations" | The first migration has not run yet (expected) |

---

## Database names

| Environment | Notes database     | Selected by         |
| ----------- | ------------------ | ------------------- |
| Local       | `notes-db-dev`     | the top-level block |
| Staging     | `notes-db-staging` | `--env staging`     |
| Production  | `notes-db`         | `--env production`  |

Each environment has its own name, and that is the invariant: `wrangler d1 <cmd> <name>` resolves by
name, so a local block calling itself `notes-db` would make a bare `wrangler d1 execute notes-db`
answer about whichever database that config binds. `pnpm run d1-databases:check` refuses one name
claimed by two databases.

To bypass the scripts:

```bash
cd workers/notes-worker && pnpm exec wrangler d1 migrations apply notes-db-dev --local --persist-to .wrangler/state
pnpm exec wrangler d1 migrations list notes-db --remote --env production -c workers/notes-worker/wrangler.toml
```

Remote commands use your `wrangler login`. [Cloudflare's D1 docs](https://developers.cloudflare.com/d1/)
are the reference for every command.
