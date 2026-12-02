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
