-- Adds the 'servicing_specialist' role (human servicing staff for boarded loans: consent, hardship intake, case review).
ALTER TABLE membership DROP CONSTRAINT IF EXISTS membership_role_check;
ALTER TABLE membership ADD CONSTRAINT membership_role_check
  CHECK (role IN ('closer', 'approver', 'auditor', 'title_peer', 'insurance_peer', 'demo_admin', 'system', 'agent', 'servicing_specialist', 'org_admin'));
