-- A disclosure hold is derived from intake state (services.loans.disclosure_gate), never stored. The previous
-- release persisted it as loan readiness and never cleared it when the upload was refused, so upgraded databases
-- carry rows that disagree with the derived gate. Re-derive them from the evaluation of the current version.
UPDATE loan
   SET readiness = 'COLLECTING',
       readiness_reason = 'NO_EVALUATION_FOR_CURRENT_VERSION'
 WHERE readiness_reason = 'REQUIRED_DISCLOSURE_UNRESOLVED'
   AND NOT EXISTS (SELECT 1 FROM evaluation e
                    WHERE e.tenant_id = loan.tenant_id AND e.loan_id = loan.loan_id
                      AND e.evaluation_id = loan.latest_evaluation_id
                      AND e.loan_version = loan.current_version);

UPDATE loan
   SET readiness = (SELECT e.status FROM evaluation e
                     WHERE e.tenant_id = loan.tenant_id AND e.loan_id = loan.loan_id
                       AND e.evaluation_id = loan.latest_evaluation_id
                       AND e.loan_version = loan.current_version),
       readiness_reason = (SELECT json_extract(e.result_json, '$.held_reason') FROM evaluation e
                            WHERE e.tenant_id = loan.tenant_id AND e.loan_id = loan.loan_id
                              AND e.evaluation_id = loan.latest_evaluation_id
                              AND e.loan_version = loan.current_version)
 WHERE readiness_reason = 'REQUIRED_DISCLOSURE_UNRESOLVED'
   AND EXISTS (SELECT 1 FROM evaluation e
                WHERE e.tenant_id = loan.tenant_id AND e.loan_id = loan.loan_id
                  AND e.evaluation_id = loan.latest_evaluation_id
                  AND e.loan_version = loan.current_version);
