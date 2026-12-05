CREATE INDEX workspace_pending_proposal_idx ON proposal (tenant_id, loan_id, created_at)
  WHERE status = 'PENDING_REVIEW';

CREATE INDEX workspace_open_task_idx ON task (tenant_id, loan_id)
  WHERE state IN ('CREATED', 'INVITED');
