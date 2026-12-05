ALTER TABLE tenant ADD COLUMN operation_mode TEXT NOT NULL DEFAULT 'demo'
  CHECK (operation_mode IN ('demo', 'workspace'));

CREATE INDEX loan_readiness_cursor_idx ON loan (tenant_id, readiness, loan_id);

CREATE TABLE agent_invocation_claim (
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  args_hash TEXT NOT NULL,
  PRIMARY KEY (tenant_id, run_id, idempotency_key),
  FOREIGN KEY (tenant_id, run_id) REFERENCES agent_run (tenant_id, run_id) ON DELETE CASCADE
);
