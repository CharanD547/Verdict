"""Request contracts (Pydantic, extra fields forbidden). Money is integer minor units; rates are decimal strings."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class EvaluationRequest(Strict):
    expected_version: int = Field(ge=1)
    rule_pack_id: str | None = None


class ArtifactUpload(Strict):
    kind: Literal["closing_disclosure", "title_notice"]
    mime: str = Field(max_length=100)
    filename: str = Field(default="upload", max_length=200)
    content_base64: str = Field(max_length=1_400_000)


class ProposalOp(Strict):
    """One typed patch operation. Allowed ops: set_cure_credit, set_disclosed_terms, set_fee_amount
    (and set_payment_destination, which the policy firewall always blocks in the MVP)."""

    op: Literal["set_cure_credit", "set_disclosed_terms", "set_fee_amount", "set_payment_destination"]
    amount_minor: int | None = None
    apr_pct: str | None = None
    finance_charge_minor: int | None = None
    amount_financed_minor: int | None = None
    disclosure: Literal["cd"] | None = None
    fee_key: str | None = None
    source_submission_id: str | None = None
    source_field_id: str | None = None


class ProposalRequest(Strict):
    action_type: str = Field(max_length=64)
    expected_version: int = Field(ge=1)
    evaluation_id: str | None = None
    ops: list[ProposalOp] = Field(default_factory=list, max_length=20)
    reason: str = Field(default="", max_length=500)

    def as_service_body(self) -> dict[str, Any]:
        d = self.model_dump()
        d["ops"] = [{k: v for k, v in op.model_dump().items() if v is not None} for op in self.ops]
        return d


class DecisionRequest(Strict):
    decision: Literal["APPROVE", "REJECT"]
    expected_version: int = Field(ge=1)
    intent_hash: str = Field(min_length=64, max_length=64)
    reason_code: Literal["VERIFIED_CORRECTION", "EVIDENCE_INSUFFICIENT", "POLICY_CONCERN", "READY_CONFIRMED", "OTHER"] = "OTHER"
    # Optional state lock (PRD record_human_decision): the loan state_digest the approver reviewed.
    expected_state_digest: str | None = Field(default=None, pattern=r"^sha256:[0-9a-f]{64}$")


class TaskRequest(Strict):
    kind: Literal["INSURANCE_BINDER", "TITLE_FEE_REVISION"]
    assignee_principal_id: str = Field(max_length=100)
    finding_id: str | None = None
    instructions: str = Field(default="", max_length=1000)
    expires_in_seconds: int = Field(default=259200, ge=60, le=1209600)


class SubmissionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fields: dict[str, Any]


class DemoRunRequest(Strict):
    run_id: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,30}$")


class Consent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    granted: bool
    statement: str = Field(default="", max_length=500)
    origins: list[str] = Field(default_factory=list, max_length=10)


class AgentRunRequest(BaseModel):
    """A human authorizes one agent run with an explicit capability list. Never carries model credentials."""

    model_config = ConfigDict(extra="forbid")
    agent_kind: Literal["closing_coordinator", "title_escrow", "hazard_insurance", "external_mcp"]
    loan_id: str | None = Field(default=None, max_length=80)
    objective: str = Field(default="", max_length=1000)
    network_name: str = Field(min_length=1, max_length=120)
    network_digest: str | None = Field(default=None, max_length=128)
    network_origin: str | None = Field(default=None, max_length=200)
    capabilities: list[str] | None = Field(default=None, max_length=30)
    consent: Consent
    inference: dict[str, str] = Field(default_factory=dict)
    max_steps: int = Field(default=24, ge=1, le=60)
    max_duration_seconds: int = Field(default=900, ge=30, le=3600)


class InvocationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tool: str = Field(min_length=1, max_length=80)
    agent: str = Field(default="unknown", max_length=80)
    arguments: dict[str, Any] = Field(default_factory=dict)


class RunTransitionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    state: Literal["WAITING_FOR_EVIDENCE", "WAITING_FOR_HUMAN", "COMPLETED", "FAILED"]
    reason: str = Field(default="", max_length=300)


class AutomationAdvanceRequest(BaseModel):
    """Advance an Offline Automation run. confirm/decline name the pending step by the digest the engine returned."""

    model_config = ConfigDict(extra="forbid")
    confirm: str | None = Field(default=None, pattern=r"^[0-9a-f]{32}$")
    decline: str | None = Field(default=None, pattern=r"^[0-9a-f]{32}$")


class CancelRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str = Field(default="cancelled by user", max_length=300)


# --------------------------------------------------------------------------- boarding (PRD §19)

DIGEST = r"^sha256:[0-9a-f]{64}$"


class ClosingAttestation(Strict):
    issuer: str = Field(max_length=100)
    key_id: str = Field(max_length=100)
    is_synthetic_demo: bool
    confirmed_at_utc: str = Field(max_length=40)
    signature_ed25519: str = Field(max_length=200)


class BoardingChecklist(Strict):
    trid_cures_settled: bool
    wire_destination_verified: bool
    hazard_binder_verified: bool
    initial_escrow_reconciled: bool


class ServicingTerms(Strict):
    investor_code: str = Field(max_length=40, pattern=r"^[A-Z0-9_]+$")
    borrower_timezone: str = Field(max_length=64, pattern=r"^[A-Za-z_]+(/[A-Za-z_+-]+)*$")
    monthly_escrow_cents: int = Field(ge=0)
    initial_escrow_balance_cents: int


class ClosingConfirmedEvent(Strict):
    """Signed by a trusted external issuer (Ed25519). Verdict never confirms funding itself."""

    event_type: Literal["ClosingConfirmedExternalEvent"]
    event_version: Literal["1.0"]
    event_id: str = Field(pattern=r"^[A-Za-z0-9_.:-]{6,80}$")
    loan_id: str = Field(max_length=100)
    final_approved_loan_version: int = Field(ge=1)
    final_cd_state_digest: str = Field(pattern=DIGEST)
    external_attestation: ClosingAttestation
    boarding_checklist: BoardingChecklist
    servicing_terms: ServicingTerms


class SimulateConfirmationRequest(Strict):
    checklist_overrides: dict[str, bool] | None = None
    borrower_timezone: str | None = Field(default=None, max_length=64)


# --------------------------------------------------------------------------- inbound servicing assist (PRD §18)

HardshipType = Literal["INCOME_REDUCTION", "UNEMPLOYMENT", "MEDICAL", "DISASTER", "DIVORCE", "DEATH_OF_BORROWER", "OTHER"]
EvidenceItem = Literal["SIGNED_FORM_710", "HARDSHIP_STATEMENT", "RECENT_30_DAY_PAYSTUB", "UNEMPLOYMENT_BENEFIT_LETTER",
                       "BANK_STATEMENTS_2_MONTHS", "TAX_RETURN", "MEDICAL_DOCUMENTATION", "DISASTER_DOCUMENTATION", "OTHER_DOCUMENT"]
Pathway = Literal["FANNIE_IMMINENT_DEFAULT_REVIEW", "SHORT_TERM_FORBEARANCE_REVIEW", "REPAYMENT_PLAN_REVIEW", "PAYMENT_DEFERRAL_REVIEW",
                  "LOAN_MODIFICATION_REVIEW"]


class ConsentGrantRequest(Strict):
    channel: Literal["PHONE", "SMS", "EMAIL"]
    category: Literal["INFO", "MKTG", "RECORDING"]
    source: Literal["INBOUND_CALL", "WRITTEN", "PORTAL", "VERIFIED_CALLBACK"]
    releases_do_not_contact: bool = False


class ConsentRevokeRequest(Strict):
    method: Literal["OPT_OUT_KEYWORD", "VERBAL", "WRITTEN", "PORTAL"]
    do_not_contact: bool = False


class HardshipReportRequest(Strict):
    servicing_account_id: str = Field(max_length=100)
    consent_id: str = Field(max_length=100)
    hardship_type: HardshipType
    income_change_pct: int | None = Field(default=None, ge=0, le=100)
    reserves_band: Literal["UNDER_25K", "AT_OR_OVER_25K", "UNDECLARED"] | None = None
    evidence_items: list[EvidenceItem] = Field(default_factory=list, max_length=20)
    call_ref: str | None = Field(default=None, max_length=80, pattern=r"^[A-Za-z0-9_-]+$")
    final: bool = False


class AssistanceCaseRequest(Strict):
    hardship_report_id: str = Field(max_length=100)
    # PROACTIVE_SOLICITATION is accepted by the schema only so the policy can refuse it explicitly (POLICY_D2_1_01).
    trigger_type: Literal["BORROWER_INITIATED_INBOUND", "DELINQUENCY_EARLY_INTERVENTION", "PROACTIVE_SOLICITATION"]
    proposed_pathways: list[Pathway] = Field(default_factory=list, max_length=5)
    contact_channel: Literal["VERIFIED_CALLBACK", "PHONE", "SMS", "EMAIL", "PORTAL"]


class CaseReviewRequest(Strict):
    action: Literal["CLAIM", "CLOSE"]
    outcome_code: Literal["REFERRED_TO_LOSS_MITIGATION_UNDERWRITING", "INFORMATION_PROVIDED", "BORROWER_WITHDREW",
                          "NO_ACTION_REQUIRED"] | None = None


class CallbackRequest(Strict):
    servicing_account_id: str = Field(max_length=100)
    case_id: str | None = Field(default=None, max_length=100)
    scheduled_for_utc: str = Field(max_length=40)


class OutreachDraftRequest(Strict):
    case_id: str = Field(max_length=100)
    template_key: str = Field(max_length=60)
    channel: Literal["PHONE", "SMS", "EMAIL"]
    variables: dict[str, str] = Field(default_factory=dict, max_length=10)
