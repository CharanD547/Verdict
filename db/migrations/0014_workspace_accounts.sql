ALTER TABLE membership ADD COLUMN task_scope_id TEXT;
ALTER TABLE task ADD COLUMN invited_fee_key TEXT;

CREATE TABLE workspace_password (
  tenant_id TEXT NOT NULL,
  principal_id TEXT NOT NULL,
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  PRIMARY KEY (tenant_id, principal_id),
  FOREIGN KEY (tenant_id, principal_id) REFERENCES membership (tenant_id, principal_id)
);

CREATE TABLE workspace_invitation (
  invitation_id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  tenant_id TEXT NOT NULL,
  principal_id TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('enroll', 'reset', 'task')),
  issued_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  revoked_at TEXT,
  FOREIGN KEY (tenant_id, principal_id) REFERENCES membership (tenant_id, principal_id)
);

CREATE INDEX workspace_invitation_member_idx ON workspace_invitation (tenant_id, principal_id, created_at);
CREATE INDEX workspace_credential_member_idx ON credential (tenant_id, principal_id, kind, revoked);
