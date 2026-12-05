-- Administrative counterparty access revocation. The state stays in the existing terminal vocabulary
-- (EXPIRED = no longer actionable); this timestamp is what separates "the lender ended it" from "it lapsed",
-- and it is the idempotency key for a repeated revocation. Records are never deleted.
ALTER TABLE task ADD COLUMN access_revoked_at TEXT;
