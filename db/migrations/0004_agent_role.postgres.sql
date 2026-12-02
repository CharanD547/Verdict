-- Adds the 'agent' role (service principals that act for a lender under a run-scoped credential).
ALTER TABLE membership DROP CONSTRAINT IF EXISTS membership_role_check;
ALTER TABLE membership ADD CONSTRAINT membership_role_check
  CHECK (role IN ('closer', 'approver', 'auditor', 'title_peer', 'insurance_peer', 'demo_admin', 'system', 'agent'));
