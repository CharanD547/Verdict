-- Durable Offline Automation and operational state.
--
-- automation_state: where each offline run stopped (status, the pending confirmation, what it
-- waits for, the last loan event it had observed) and a lease with a fencing token. A process
-- advances a run only while it holds an unexpired lease; every acquisition increments `fence`,
-- and the gateway re-checks the fence inside the same transaction as each write, so a process
-- whose lease expired cannot commit anything for the run.

CREATE TABLE automation_state (
  tenant_id         TEXT NOT NULL,
  run_id            TEXT NOT NULL,
  loan_id           TEXT NOT NULL,
  status            TEXT NOT NULL,
  message           TEXT,
  pending_json      TEXT,
  waiting_json      TEXT,
  event_cursor      INTEGER NOT NULL DEFAULT 0,
  resumes           INTEGER NOT NULL DEFAULT 0,
  lease_owner       TEXT,
  lease_expires_at  TEXT,
  fence             INTEGER NOT NULL DEFAULT 0,
  last_error        TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  PRIMARY KEY (tenant_id, run_id)
);
CREATE INDEX automation_state_status_idx ON automation_state (status);

-- One row per worker process: liveness for health checks, and a clean STOPPED on shutdown.
CREATE TABLE worker_heartbeat (
  worker_id    TEXT PRIMARY KEY,
  hostname     TEXT NOT NULL,
  state        TEXT NOT NULL CHECK (state IN ('RUNNING', 'STOPPING', 'STOPPED')),
  started_at   TEXT NOT NULL,
  beat_at      TEXT NOT NULL,
  detail_json  TEXT NOT NULL
);

-- Fixed-window counters shared by every API process (public endpoints only).
CREATE TABLE rate_window (
  bucket        TEXT NOT NULL,
  window_start  TEXT NOT NULL,
  hits          INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
);

-- Set when the retention sweep has revoked an expired session's credentials.
ALTER TABLE demo_session ADD COLUMN ended_at TEXT;
