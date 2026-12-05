-- RFC-001 B0/B2 schema. Portable SQL (PostgreSQL 15+ and SQLite 3.35+).
-- Money: integer minor units (BIGINT). Rates: decimal strings. Timestamps: ISO-8601 UTC text
-- (lexicographically ordered). JSON stored as canonical text.
-- Every domain row carries tenant_id; composite foreign keys enforce same-tenant relationships.

CREATE TABLE tenant (
  tenant_id     TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE principal (
  principal_id  TEXT PRIMARY KEY,
  display_name  TEXT NOT NULL,
  idp_subject   TEXT NOT NULL UNIQUE,
  kind          TEXT NOT NULL CHECK (kind IN ('human', 'service')),
  created_at    TEXT NOT NULL
);

CREATE TABLE membership (
  tenant_id        TEXT NOT NULL REFERENCES tenant (tenant_id),
  principal_id     TEXT NOT NULL REFERENCES principal (principal_id),
  role             TEXT NOT NULL CHECK (role IN ('closer', 'approver', 'auditor', 'title_peer', 'insurance_peer', 'demo_admin', 'system')),
  organization_id  TEXT NOT NULL,
  loan_scope_json  TEXT NOT NULL,
  active           INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, principal_id)
);

CREATE TABLE rule_pack (
  rule_pack_id        TEXT PRIMARY KEY,
  version             TEXT NOT NULL,
  jurisdiction        TEXT NOT NULL,
  product_scope_json  TEXT NOT NULL,
  effective_from      TEXT NOT NULL,
  effective_to        TEXT,
  approved_by         TEXT NOT NULL,
  source_uri          TEXT NOT NULL,
  source_digest       TEXT NOT NULL,
  test_suite_version  TEXT NOT NULL,
  status              TEXT NOT NULL,
  body_json           TEXT NOT NULL,
  loaded_at           TEXT NOT NULL
);

CREATE TABLE loan (
  tenant_id        TEXT NOT NULL REFERENCES tenant (tenant_id),
  loan_id          TEXT NOT NULL,
  external_ref     TEXT NOT NULL,
  product_type     TEXT NOT NULL,
  currency         TEXT NOT NULL,
  closing_date     TEXT NOT NULL,
  current_version  INTEGER NOT NULL,
  readiness        TEXT NOT NULL CHECK (readiness IN ('COLLECTING', 'EVALUATING', 'HELD', 'REVIEW_READY', 'READY_FOR_EXTERNAL_REVIEW')),
  readiness_reason TEXT,
  latest_evaluation_id TEXT,
  last_event_seq   INTEGER NOT NULL DEFAULT 0,
  run_id           TEXT NOT NULL,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  PRIMARY KEY (tenant_id, loan_id),
  UNIQUE (tenant_id, external_ref)
);

CREATE TABLE loan_version (
  tenant_id      TEXT NOT NULL,
  loan_id        TEXT NOT NULL,
  version        INTEGER NOT NULL,
  snapshot_json  TEXT NOT NULL,
  snapshot_hash  TEXT NOT NULL,
  cause          TEXT NOT NULL,
  created_by     TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  PRIMARY KEY (tenant_id, loan_id, version),
  FOREIGN KEY (tenant_id, loan_id) REFERENCES loan (tenant_id, loan_id)
);

CREATE TABLE artifact (
  tenant_id         TEXT NOT NULL,
  artifact_id       TEXT NOT NULL,
  loan_id           TEXT NOT NULL,
  sha256            TEXT NOT NULL,
  object_key        TEXT NOT NULL,
  mime              TEXT NOT NULL,
  size_bytes        INTEGER NOT NULL,
  kind              TEXT NOT NULL,
  source            TEXT NOT NULL,
  received_by       TEXT NOT NULL,
  received_at       TEXT NOT NULL,
  classification    TEXT NOT NULL,
  PRIMARY KEY (tenant_id, artifact_id),
  UNIQUE (tenant_id, loan_id, sha256),
  FOREIGN KEY (tenant_id, loan_id) REFERENCES loan (tenant_id, loan_id)
);

-- Processing state is separate from the immutable artifact row.
CREATE TABLE artifact_processing (
  tenant_id     TEXT NOT NULL,
  artifact_id   TEXT NOT NULL,
  state         TEXT NOT NULL CHECK (state IN ('QUARANTINED', 'PARSED', 'APPLIED', 'EVIDENCE_ONLY', 'REJECTED')),
  reason        TEXT,
  job_id        TEXT,
  updated_at    TEXT NOT NULL,
  PRIMARY KEY (tenant_id, artifact_id),
  FOREIGN KEY (tenant_id, artifact_id) REFERENCES artifact (tenant_id, artifact_id)
);

CREATE TABLE field_evidence (
  tenant_id              TEXT NOT NULL,
  field_id               TEXT NOT NULL,
  artifact_id            TEXT NOT NULL,
  json_pointer           TEXT NOT NULL,
  page                   INTEGER,
  bbox_json              TEXT,
  raw_text               TEXT NOT NULL,
  normalized_value_json  TEXT NOT NULL,
  integrity              TEXT NOT NULL CHECK (integrity IN ('untrusted', 'verified')),
  sensitivity            TEXT NOT NULL CHECK (sensitivity IN ('public', 'internal', 'npi', 'restricted')),
  source_identity        TEXT NOT NULL,
  lineage_json           TEXT NOT NULL,
  review_status          TEXT NOT NULL,
  PRIMARY KEY (tenant_id, field_id),
  FOREIGN KEY (tenant_id, artifact_id) REFERENCES artifact (tenant_id, artifact_id)
);

CREATE TABLE evaluation (
  tenant_id      TEXT NOT NULL,
  evaluation_id  TEXT NOT NULL,
  loan_id        TEXT NOT NULL,
  loan_version   INTEGER NOT NULL,
  rule_pack_id   TEXT,
  as_of          TEXT NOT NULL,
  inputs_hash    TEXT NOT NULL,
  result_hash    TEXT NOT NULL,
  status         TEXT NOT NULL,
  result_json    TEXT NOT NULL,
  created_by     TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  PRIMARY KEY (tenant_id, evaluation_id),
  UNIQUE (tenant_id, loan_id, loan_version, inputs_hash),
  FOREIGN KEY (tenant_id, loan_id, loan_version) REFERENCES loan_version (tenant_id, loan_id, version)
);

CREATE TABLE finding (
  tenant_id          TEXT NOT NULL,
  finding_id         TEXT NOT NULL,
  evaluation_id      TEXT NOT NULL,
  loan_id            TEXT NOT NULL,
  rule_id            TEXT NOT NULL,
  rule_version       TEXT NOT NULL,
  status             TEXT NOT NULL CHECK (status IN ('PASS', 'FAIL', 'UNKNOWN', 'NOT_APPLICABLE')),
  severity           TEXT NOT NULL,
  blocking           INTEGER NOT NULL,
  amount_minor       BIGINT,
  evidence_refs_json TEXT NOT NULL,
  state              TEXT NOT NULL CHECK (state IN ('OPEN', 'EVIDENCE_REQUESTED', 'RESOLVED', 'SUPERSEDED', 'DISPUTED', 'CLOSED')),
  updated_at         TEXT NOT NULL,
  PRIMARY KEY (tenant_id, finding_id),
  UNIQUE (tenant_id, evaluation_id, rule_id),
  FOREIGN KEY (tenant_id, evaluation_id) REFERENCES evaluation (tenant_id, evaluation_id)
);

CREATE TABLE proposal (
  tenant_id         TEXT NOT NULL,
  proposal_id       TEXT NOT NULL,
  loan_id           TEXT NOT NULL,
  action_type       TEXT NOT NULL,
  expected_version  INTEGER NOT NULL,
  evaluation_id     TEXT NOT NULL,
  rule_pack_id      TEXT NOT NULL,
  intent_json       TEXT NOT NULL,
  intent_hash       TEXT NOT NULL,
  preview_json      TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED', 'STALE', 'CANCELLED')),
  status_reason     TEXT,
  expires_at        TEXT NOT NULL,
  created_by        TEXT NOT NULL,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  PRIMARY KEY (tenant_id, proposal_id),
  FOREIGN KEY (tenant_id, loan_id) REFERENCES loan (tenant_id, loan_id),
  FOREIGN KEY (tenant_id, evaluation_id) REFERENCES evaluation (tenant_id, evaluation_id)
);

-- UNIQUE(proposal_id): at most one decision per proposal, ever.
CREATE TABLE decision (
  tenant_id          TEXT NOT NULL,
  decision_id        TEXT NOT NULL,
  proposal_id        TEXT NOT NULL,
  actor_principal_id TEXT NOT NULL,
  disposition        TEXT NOT NULL CHECK (disposition IN ('APPROVE', 'REJECT')),
  reason_code        TEXT NOT NULL,
  auth_context_json  TEXT NOT NULL,
  intent_hash        TEXT NOT NULL,
  resulting_version  INTEGER,
  audit_event_id     TEXT NOT NULL,
  created_at         TEXT NOT NULL,
  PRIMARY KEY (tenant_id, decision_id),
  UNIQUE (tenant_id, proposal_id),
  FOREIGN KEY (tenant_id, proposal_id) REFERENCES proposal (tenant_id, proposal_id)
);

CREATE TABLE commit_record (
  tenant_id     TEXT NOT NULL,
  commit_id     TEXT NOT NULL,
  proposal_id   TEXT NOT NULL,
  loan_id       TEXT NOT NULL,
  from_version  INTEGER NOT NULL,
  to_version    INTEGER,
  state         TEXT NOT NULL CHECK (state IN ('INTENT_RECORDED', 'APPLIED', 'QUEUED', 'ACKNOWLEDGED', 'FAILED', 'UNCERTAIN')),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  PRIMARY KEY (tenant_id, commit_id),
  UNIQUE (tenant_id, proposal_id)
);

CREATE TABLE task (
  tenant_id              TEXT NOT NULL,
  task_id                TEXT NOT NULL,
  loan_id                TEXT NOT NULL,
  kind                   TEXT NOT NULL CHECK (kind IN ('INSURANCE_BINDER', 'TITLE_FEE_REVISION')),
  assignee_principal_id  TEXT NOT NULL,
  permitted_fields_json  TEXT NOT NULL,
  finding_id             TEXT,
  instructions           TEXT NOT NULL,
  state                  TEXT NOT NULL CHECK (state IN ('CREATED', 'INVITED', 'SUBMITTED', 'VALIDATED', 'REJECTED', 'EXPIRED')),
  expires_at             TEXT NOT NULL,
  created_by             TEXT NOT NULL,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL,
  PRIMARY KEY (tenant_id, task_id),
  FOREIGN KEY (tenant_id, loan_id) REFERENCES loan (tenant_id, loan_id)
);

CREATE TABLE task_submission (
  tenant_id      TEXT NOT NULL,
  submission_id  TEXT NOT NULL,
  task_id        TEXT NOT NULL,
  submitted_by   TEXT NOT NULL,
  fields_json    TEXT NOT NULL,
  state          TEXT NOT NULL CHECK (state IN ('VALIDATED', 'REJECTED')),
  reasons_json   TEXT NOT NULL,
  applied_version INTEGER,
  created_at     TEXT NOT NULL,
  PRIMARY KEY (tenant_id, submission_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES task (tenant_id, task_id)
);

CREATE TABLE audit_chain_head (
  chain_id   TEXT PRIMARY KEY,
  tenant_id  TEXT NOT NULL,
  last_seq   INTEGER NOT NULL,
  last_hash  TEXT NOT NULL
);

CREATE TABLE audit_event (
  tenant_id      TEXT NOT NULL,
  event_id       TEXT NOT NULL,
  loan_id        TEXT NOT NULL,
  chain_id       TEXT NOT NULL,
  seq            INTEGER NOT NULL,
  event_type     TEXT NOT NULL,
  envelope_json  TEXT NOT NULL,
  prev_hash      TEXT NOT NULL,
  event_hash     TEXT NOT NULL,
  occurred_at    TEXT NOT NULL,
  PRIMARY KEY (tenant_id, event_id),
  UNIQUE (chain_id, seq)
);

CREATE TABLE domain_event (
  tenant_id       TEXT NOT NULL,
  event_id        TEXT NOT NULL,
  loan_id         TEXT NOT NULL,
  seq             INTEGER NOT NULL,
  event_type      TEXT NOT NULL,
  loan_version    INTEGER NOT NULL,
  occurred_at     TEXT NOT NULL,
  actor_ref       TEXT NOT NULL,
  correlation_id  TEXT NOT NULL,
  causation_id    TEXT,
  schema_version  INTEGER NOT NULL,
  payload_json    TEXT NOT NULL,
  PRIMARY KEY (tenant_id, event_id),
  UNIQUE (tenant_id, loan_id, seq)
);

CREATE TABLE outbox (
  tenant_id            TEXT NOT NULL,
  outbox_id            TEXT NOT NULL,
  event_id             TEXT NOT NULL,
  destination          TEXT NOT NULL,
  idempotency_key      TEXT NOT NULL UNIQUE,
  payload_json         TEXT NOT NULL,
  state                TEXT NOT NULL CHECK (state IN ('PENDING', 'DELIVERED', 'FAILED', 'UNCERTAIN', 'DEAD')),
  attempts             INTEGER NOT NULL DEFAULT 0,
  provider_request_id  TEXT,
  last_error           TEXT,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  PRIMARY KEY (tenant_id, outbox_id)
);

CREATE TABLE job (
  job_id            TEXT PRIMARY KEY,
  tenant_id         TEXT NOT NULL,
  kind              TEXT NOT NULL,
  payload_json      TEXT NOT NULL,
  dedupe_key        TEXT NOT NULL UNIQUE,
  state             TEXT NOT NULL CHECK (state IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'DEAD')),
  attempt           INTEGER NOT NULL DEFAULT 0,
  max_attempts      INTEGER NOT NULL,
  lease_owner       TEXT,
  lease_expires_at  TEXT,
  run_after         TEXT NOT NULL,
  checkpoint_json   TEXT,
  last_error        TEXT,
  correlation_id    TEXT NOT NULL,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX job_claim_idx ON job (state, run_after);

CREATE TABLE idempotency_record (
  tenant_id     TEXT NOT NULL,
  principal_id  TEXT NOT NULL,
  idem_key      TEXT NOT NULL,
  route         TEXT NOT NULL,
  request_hash  TEXT NOT NULL,
  status_code   INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  PRIMARY KEY (tenant_id, principal_id, idem_key)
);
