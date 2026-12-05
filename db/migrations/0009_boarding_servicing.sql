-- Loan Boarding Handover and Inbound Servicing Assist (PRD §16, §18, §19).
--
-- A servicing account can only be opened from a verified external closing confirmation: Verdict never
-- executes funding. Servicing data is read-only to agents; every write here is a reversible draft or
-- intake record. Nothing in these tables changes loan terms, payments or obligations.
-- Money is integer minor units (cents). Timestamps are ISO-8601 UTC text, as elsewhere.

CREATE TABLE external_closing_event (
  tenant_id             TEXT NOT NULL,
  event_id              TEXT NOT NULL,
  loan_id               TEXT NOT NULL,
  issuer                TEXT NOT NULL,
  key_id                TEXT NOT NULL,
  is_synthetic_demo     INTEGER NOT NULL,
  final_loan_version    INTEGER NOT NULL,
  final_cd_state_digest TEXT NOT NULL,
  confirmed_at          TEXT NOT NULL,
  event_hash            TEXT NOT NULL,
  event_json            TEXT NOT NULL,
  signature             TEXT NOT NULL,
  signature_verified    INTEGER NOT NULL CHECK (signature_verified = 1),
  received_by           TEXT NOT NULL,
  received_at           TEXT NOT NULL,
  PRIMARY KEY (tenant_id, event_id)
);

CREATE TABLE servicing_account (
  tenant_id              TEXT NOT NULL,
  servicing_account_id   TEXT NOT NULL,
  loan_id                TEXT NOT NULL,
  boarding_event_id      TEXT NOT NULL,
  boarded_loan_version   INTEGER NOT NULL,
  investor_code          TEXT NOT NULL,
  principal_minor        INTEGER NOT NULL,
  note_rate_pct          TEXT NOT NULL,
  term_months            INTEGER NOT NULL,
  monthly_pi_minor       INTEGER NOT NULL,
  monthly_escrow_minor   INTEGER NOT NULL,
  monthly_pitia_minor    INTEGER NOT NULL,
  escrow_balance_minor   INTEGER NOT NULL,
  first_due_date         TEXT NOT NULL,
  next_due_date          TEXT NOT NULL,
  days_past_due          INTEGER NOT NULL DEFAULT 0 CHECK (days_past_due >= 0),
  borrower_timezone      TEXT NOT NULL,
  do_not_contact         INTEGER NOT NULL DEFAULT 0,
  active                 INTEGER NOT NULL DEFAULT 1,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL,
  PRIMARY KEY (tenant_id, servicing_account_id),
  UNIQUE (tenant_id, loan_id),
  FOREIGN KEY (tenant_id, boarding_event_id) REFERENCES external_closing_event (tenant_id, event_id)
);

CREATE TABLE consent_record (
  tenant_id             TEXT NOT NULL,
  consent_id            TEXT NOT NULL,
  servicing_account_id  TEXT NOT NULL,
  channel               TEXT NOT NULL CHECK (channel IN ('PHONE', 'SMS', 'EMAIL')),
  category              TEXT NOT NULL CHECK (category IN ('INFO', 'MKTG', 'RECORDING')),
  granted_at            TEXT NOT NULL,
  granted_by            TEXT NOT NULL,
  source                TEXT NOT NULL,
  revoked_at            TEXT,
  revoked_by            TEXT,
  opt_out_method        TEXT,
  PRIMARY KEY (tenant_id, consent_id)
);
CREATE INDEX consent_record_account_idx ON consent_record (tenant_id, servicing_account_id);

CREATE TABLE hardship_report (
  tenant_id             TEXT NOT NULL,
  report_id             TEXT NOT NULL,
  servicing_account_id  TEXT NOT NULL,
  consent_id            TEXT NOT NULL,
  status                TEXT NOT NULL CHECK (status IN ('DRAFT_INCOMPLETE', 'SUBMITTED')),
  hardship_type         TEXT NOT NULL,
  reserves_band         TEXT NOT NULL CHECK (reserves_band IN ('UNDER_25K', 'AT_OR_OVER_25K', 'UNDECLARED')),
  income_change_pct     INTEGER,
  evidence_json         TEXT NOT NULL,
  missing_items_json    TEXT NOT NULL,
  call_ref              TEXT,
  created_by            TEXT NOT NULL,
  created_at            TEXT NOT NULL,
  PRIMARY KEY (tenant_id, report_id)
);

CREATE TABLE assistance_case (
  tenant_id              TEXT NOT NULL,
  case_id                TEXT NOT NULL,
  servicing_account_id   TEXT NOT NULL,
  hardship_report_id     TEXT NOT NULL,
  -- Proactive solicitation of current / <30-day borrowers is never a valid trigger (Fannie Mae D2-1-01).
  trigger_type           TEXT NOT NULL CHECK (trigger_type IN ('BORROWER_INITIATED_INBOUND', 'DELINQUENCY_EARLY_INTERVENTION')),
  days_past_due_at_open  INTEGER NOT NULL,
  status                 TEXT NOT NULL CHECK (status IN ('QUEUED_FOR_HUMAN_SPECIALIST', 'IN_REVIEW', 'CLOSED')),
  completeness           TEXT NOT NULL CHECK (completeness IN ('COMPLETE', 'INCOMPLETE')),
  missing_items_json     TEXT NOT NULL,
  proposed_pathways_json TEXT NOT NULL,
  contact_channel        TEXT NOT NULL,
  ack_due_by             TEXT NOT NULL,
  decision_due_by        TEXT NOT NULL,
  assigned_specialist_id TEXT,
  outcome_code           TEXT,
  created_by             TEXT NOT NULL,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL,
  PRIMARY KEY (tenant_id, case_id)
);

CREATE TABLE callback_request (
  tenant_id             TEXT NOT NULL,
  callback_id           TEXT NOT NULL,
  servicing_account_id  TEXT NOT NULL,
  case_id               TEXT,
  consent_id            TEXT NOT NULL,
  scheduled_for_utc     TEXT NOT NULL,
  local_time            TEXT NOT NULL,
  status                TEXT NOT NULL CHECK (status IN ('SCHEDULED', 'CANCELLED', 'COMPLETED')),
  cancel_reason         TEXT,
  created_by            TEXT NOT NULL,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL,
  PRIMARY KEY (tenant_id, callback_id)
);

CREATE TABLE outreach_draft (
  tenant_id             TEXT NOT NULL,
  draft_id              TEXT NOT NULL,
  case_id               TEXT NOT NULL,
  template_key          TEXT NOT NULL,
  template_version      INTEGER NOT NULL,
  channel               TEXT NOT NULL,
  body                  TEXT NOT NULL,
  body_hash             TEXT NOT NULL,
  status                TEXT NOT NULL CHECK (status IN ('PENDING_HUMAN_REVIEW')),
  created_by            TEXT NOT NULL,
  created_at            TEXT NOT NULL,
  PRIMARY KEY (tenant_id, draft_id)
);
