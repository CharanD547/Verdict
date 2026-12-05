-- Adds the 'servicing_specialist' role (human servicing staff for boarded loans: consent, hardship intake, case review).
-- SQLite cannot alter a CHECK constraint, so the membership table is rebuilt with its rows preserved.
CREATE TABLE membership_v13 (
  tenant_id        TEXT NOT NULL REFERENCES tenant (tenant_id),
  principal_id     TEXT NOT NULL REFERENCES principal (principal_id),
  role             TEXT NOT NULL CHECK (role IN ('closer', 'approver', 'auditor', 'title_peer', 'insurance_peer', 'demo_admin', 'system', 'agent',
                                                 'servicing_specialist', 'org_admin')),
  organization_id  TEXT NOT NULL,
  loan_scope_json  TEXT NOT NULL,
  active           INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, principal_id)
);
INSERT INTO membership_v13 (tenant_id, principal_id, role, organization_id, loan_scope_json, active)
  SELECT tenant_id, principal_id, role, organization_id, loan_scope_json, active FROM membership;
DROP TABLE membership;
ALTER TABLE membership_v13 RENAME TO membership;
