from mortgage.services.tasks import _semantic_check, format_task


def test_bound_insurance_needs_positive_coverage_and_a_real_date_if_supplied():
    def reasons(status, **fields):
        return _semantic_check("INSURANCE_BINDER", {"binder_status": status, **fields}, {})

    assert reasons("PENDING") == []
    assert reasons("BOUND", annual_premium_minor=145000)
    assert reasons("BOUND", coverage_amount_minor=0)
    assert reasons("BOUND", coverage_amount_minor=1, effective_date="2026-02-29")
    assert reasons("BOUND", coverage_amount_minor=1, effective_date="2028-02-29") == []


def test_old_investigation_text_never_leaves_lender_view():
    row = dict(task_id="test", kind="INSURANCE_BINDER", state="REJECTED",
               permitted_fields_json="[]", instructions="Private finding · investigation run-x",
               expires_at="2026-12-10", origin_run_id="run-x", invited_fee_key=None,
               origin_report_hash="internal", origin_claim_group="observations",
               origin_claim_type="FINANCIAL", origin_claim_index=0, loan_id="loan",
               assignee_principal_id="peer", finding_id="finding")
    for restricted in (True, False):
        public = format_task(row, loan_ref=None, peer=True, restricted=restricted)
        assert "coverage" in public["instructions"]
        assert "origin" not in public and "Private" not in str(public) and "run-x" not in str(public)
    lender = format_task(row, loan_ref=None, peer=False, restricted=False)
    assert lender["instructions"] == row["instructions"]
    assert lender["origin"]["run_id"] == "run-x"
