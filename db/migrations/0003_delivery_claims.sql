ALTER TABLE outbox ADD COLUMN claim_token TEXT;
ALTER TABLE outbox ADD COLUMN claim_expires_at TEXT;
ALTER TABLE outbox ADD COLUMN run_after TEXT;
ALTER TABLE task ADD COLUMN expected_version INTEGER;

CREATE INDEX outbox_delivery_poll ON outbox (state, claim_expires_at, run_after, created_at);
CREATE INDEX artifact_latest_kind ON artifact (tenant_id, loan_id, kind, received_at, artifact_id);
