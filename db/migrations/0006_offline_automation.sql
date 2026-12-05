-- Offline Automation: the deterministic engine's decision log, one row per decision it made for a
-- run (which rule fired, why, and which capability it chose). What actually executed stays in
-- agent_invocation; this table only explains the choice. It never holds credentials or model output.

CREATE TABLE automation_decision (
  tenant_id       TEXT NOT NULL,
  run_id          TEXT NOT NULL,
  seq             INTEGER NOT NULL,
  workflow        TEXT NOT NULL,
  rule            TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('read', 'write', 'wait', 'finish', 'handoff', 'refresh')),
  rationale       TEXT NOT NULL,
  tool            TEXT,
  digest          TEXT,
  invocation_seq  INTEGER,
  outcome         TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  PRIMARY KEY (tenant_id, run_id, seq)
);
