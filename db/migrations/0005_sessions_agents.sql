-- Isolated synthetic sessions, hashed bearer credentials, and durable agent execution records.
-- Tokens are never stored: only SHA-256 digests. Agent runs never hold human-decision permissions.

CREATE TABLE demo_session (
  session_id   TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL UNIQUE REFERENCES tenant (tenant_id),
  created_at   TEXT NOT NULL,
  expires_at   TEXT NOT NULL
);

CREATE TABLE credential (
  token_hash       TEXT PRIMARY KEY,
  kind             TEXT NOT NULL CHECK (kind IN ('session', 'agent_run')),
  tenant_id        TEXT NOT NULL,
  principal_id     TEXT NOT NULL,
  session_id       TEXT,
  run_id           TEXT,
  loan_scope_json  TEXT,
  expires_at       TEXT NOT NULL,
  revoked          INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL
);
CREATE INDEX credential_run_idx ON credential (tenant_id, run_id);

CREATE TABLE agent_run (
  tenant_id                   TEXT NOT NULL,
  run_id                      TEXT NOT NULL,
  loan_id                     TEXT,
  agent_kind                  TEXT NOT NULL CHECK (agent_kind IN ('closing_coordinator', 'title_escrow', 'hazard_insurance', 'external_mcp')),
  objective                   TEXT NOT NULL,
  network_name                TEXT NOT NULL,
  network_digest              TEXT,
  network_origin              TEXT,
  agent_principal_id          TEXT NOT NULL,
  authorized_by               TEXT NOT NULL,
  approved_capabilities_json  TEXT NOT NULL,
  consent_json                TEXT NOT NULL,
  inference_json              TEXT NOT NULL,
  state                       TEXT NOT NULL CHECK (state IN ('CREATED', 'AUTHORIZED', 'RUNNING', 'WAITING_FOR_EVIDENCE', 'WAITING_FOR_HUMAN',
                                                             'COMPLETED', 'FAILED', 'CANCELLED', 'BLOCKED', 'STALE')),
  state_reason                TEXT,
  loan_version_at_start       INTEGER,
  max_steps                   INTEGER NOT NULL,
  steps_used                  INTEGER NOT NULL DEFAULT 0,
  deadline_at                 TEXT NOT NULL,
  correlation_id              TEXT NOT NULL,
  outcome_json                TEXT,
  created_at                  TEXT NOT NULL,
  updated_at                  TEXT NOT NULL,
  PRIMARY KEY (tenant_id, run_id)
);
CREATE INDEX agent_run_loan_idx ON agent_run (tenant_id, loan_id, created_at);

CREATE TABLE agent_invocation (
  tenant_id        TEXT NOT NULL,
  invocation_id    TEXT NOT NULL,
  run_id           TEXT NOT NULL,
  seq              INTEGER NOT NULL,
  agent_name       TEXT NOT NULL,
  tool_name        TEXT NOT NULL,
  classification   TEXT NOT NULL CHECK (classification IN ('read', 'write')),
  args_json        TEXT NOT NULL,
  args_hash        TEXT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('SUCCEEDED', 'REFUSED', 'DENIED', 'STALE', 'FAILED')),
  result_json      TEXT NOT NULL,
  error_code       TEXT,
  loan_version     INTEGER,
  idempotency_key  TEXT,
  duration_ms      INTEGER NOT NULL,
  audit_event_id   TEXT,
  created_at       TEXT NOT NULL,
  PRIMARY KEY (tenant_id, invocation_id),
  UNIQUE (tenant_id, run_id, seq),
  UNIQUE (tenant_id, run_id, idempotency_key),
  FOREIGN KEY (tenant_id, run_id) REFERENCES agent_run (tenant_id, run_id)
);
