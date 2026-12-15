-- Realm-scoped sign-in invitations for invite-only products.
--
-- Answers "may this address sign in to this realm at all". Applied to every realm's auth store,
-- so an invite-only product's invitations live in its own isolated database.
--
-- Timestamps are ISO-8601 text (matching 0001's convention). They sort
-- lexicographically, so `expiresAt > ?` is a correct index range scan.

CREATE TABLE IF NOT EXISTS "sign_in_invitation" (
    "id"         text NOT NULL PRIMARY KEY,
    -- Normalized: trimmed + lower-cased. must match the normalization the
    -- sign-in policy applies, or the unique index and the lookup disagree.
    "email"      text NOT NULL,
    -- Issuer's email, not a user FK: a bootstrap owner may have no user row yet
    -- (they are allowed in by the manifest allow-list, not by a stored account).
    "invitedBy"  text NOT NULL,
    "createdAt"  text NOT NULL,
    "expiresAt"  text NOT NULL,
    "revokedAt"  text,
    "redeemedAt" text,
    -- user.id in THIS realm's database.
    "redeemedBy" text,
    "note"       text
);

-- At most one OUTSTANDING invitation per address. Redeemed and revoked rows are
-- exempt so history is retained and an address can be re-invited after a
-- revocation. D1/SQLite support partial indexes.
CREATE UNIQUE INDEX IF NOT EXISTS "sign_in_invitation_live_email_idx"
    ON "sign_in_invitation" ("email")
    WHERE "revokedAt" IS NULL AND "redeemedAt" IS NULL;

-- The sign-in hot path: one lookup by address on every /auth/* send.
CREATE INDEX IF NOT EXISTS "sign_in_invitation_email_idx"
    ON "sign_in_invitation" ("email");

CREATE INDEX IF NOT EXISTS "sign_in_invitation_expires_idx"
    ON "sign_in_invitation" ("expiresAt");
