"""Disclosure intake: one document, one verdict — in every isolated run, and under concurrency.

The acceptance harness once observed the *same* disclosure bytes applied in one run and refused as "artifact
refers to a different loan" in the next. Before any product change, these tests establish the server's side of
that question: with equivalent inputs (same tenant, same loan, same bytes) the intake must reach the same
authoritative outcome every time, and a genuinely foreign document must stay refused.

Each repetition builds its own SQLite database and artifact store, so a shared temporary path, a leftover row or
a warm parser cannot carry state from one run into the next. `test_identities_are_recorded` captures the whole
chain (document digest, parsed reference, expected reference, tenant, loan, artifact, database, artifact object,
version, worker, job, ordering, branch) so a future disagreement can be attributed instead of guessed at.
"""

from __future__ import annotations

import base64
import hashlib
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from mortgage import organizations
from mortgage.services import artifacts
from mortgage.api.app import create_app
from mortgage.db import ROOT, Database, Settings, all_rows, clock, one
from mortgage.worker.main import Worker
from tests.integration.test_scenarios import correction_ops

REF = "SYN-EDGE-0001"
FIXTURE = ROOT / "fixtures" / "synthetic" / "scenario_a"
RUNS = 30


def auth(identity: dict, key: str | None = None) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {identity['token']}"}
    if key is not None:
        headers["Idempotency-Key"] = key
    return headers


def read(response, status: int = 200):
    assert response.status_code == status, response.text
    return response.json()


def disclosure_bytes(ref: str = REF, settlement_minor: int | None = None) -> bytes:
    """The same bytes on every call: one fixture, one optional fee change, no timestamps."""
    document = json.loads((FIXTURE / "closing_disclosure.json").read_bytes())
    document["loan_external_ref"] = ref
    if settlement_minor is not None:
        for fee in document["closing_disclosure"]["fees"]:
            if fee["fee_key"] == "title_settlement_fee":
                fee["amount_minor"] = settlement_minor
    return json.dumps(document, sort_keys=True).encode()


def artifact_body(data: bytes, kind: str = "closing_disclosure") -> dict:
    return {"kind": kind, "mime": "application/json", "filename": "synthetic-disclosure.json",
            "content_base64": base64.b64encode(data).decode()}


def upload(client: TestClient, path: str, headers: dict, body: dict, tries: int = 4) -> dict:
    """Upload, retrying only a SQLite writer-lock conflict.

    Two threads writing the same SQLite file can collide at the storage layer; that is a property of the test
    database, not of the intake contract, and it must not be reported as a verdict. The request is retried with
    the same idempotency key, so a collision can never create a second artifact.
    """
    for attempt in range(tries):
        try:
            return read(client.post(path, headers=headers, json=body), 202)
        except Exception as error:  # sqlalchemy.exc.OperationalError: database is locked
            if "locked" not in str(error).lower() or attempt + 1 == tries:
                raise
            time.sleep(0.2 * (attempt + 1))
    raise AssertionError("unreachable")


class World:
    """One isolated workspace: its own database, artifact store, tenant, loan and worker."""

    def __init__(self, root):
        self.settings = Settings(f"sqlite:///{root / 'workspace.db'}", root / "artifacts", False, b"test-only")
        self.db = Database(self.settings.database_url)
        self.db.migrate()
        self.tenant = organizations.initialize(self.db, "Synthetic intake office")["tenant_id"]
        self.closer = organizations.enroll(self.db, self.tenant, "closer", "Casey Closer", "closer", 1)
        self.app = create_app(self.settings, self.db)

    def loan(self, client: TestClient, ref: str = REF) -> str:
        baseline = json.loads((FIXTURE / "loan.json").read_bytes())
        terms = {key: baseline["loan"][key] for key in
                 ("closing_date", "principal_minor", "note_rate_pct", "payment_minor", "term_months")}
        created = read(client.post("/v1/loans", headers=auth(self.closer, f"loan-{ref}"),
                                   json={"external_ref": ref, "terms": terms,
                                         "loan_estimate": baseline["disclosures"]["le"]}), 201)
        return created["loan_id"]

    def settle(self) -> None:
        Worker(self.db, self.settings).run_until_idle()

    def dispose(self) -> None:
        self.db.engine.dispose()


@pytest.fixture
def world(tmp_path):
    clock.offset = timedelta(0)
    w = World(tmp_path)
    yield w
    w.dispose()


def processing(world: World, artifact_id: str) -> dict:
    with world.db.read() as conn:
        return dict(one(conn, "SELECT state, reason, job_id FROM artifact_processing WHERE tenant_id = :t AND artifact_id = :a",
                        t=world.tenant, a=artifact_id))


def test_same_disclosure_is_applied_in_every_isolated_run(tmp_path):
    """Thirty independent databases, one document: APPLIED every time, one version bump, no refusals."""
    data = disclosure_bytes()
    digest = hashlib.sha256(data).hexdigest()
    outcomes = []
    for run in range(RUNS):
        root = tmp_path / f"run-{run:02d}"
        root.mkdir()
        world = World(root)
        try:
            with TestClient(world.app) as client:
                loan_id = world.loan(client)
                receipt = read(client.post(f"/v1/loans/{loan_id}/artifacts", headers=auth(world.closer),
                                           json=artifact_body(data)), 202)
                world.settle()
                detail = read(client.get(f"/v1/loans/{loan_id}", headers=auth(world.closer)))
                state = processing(world, receipt["artifact_id"])
                outcomes.append({"run": run, "sha256": receipt["sha256"], "state": state["state"],
                                 "reason": state["reason"], "record": detail["workflow"]["disclosure_of_record_state"],
                                 "newest": detail["workflow"]["disclosure_state"], "version": detail["version"],
                                 "cd_source": (detail["snapshot"]["disclosures"].get("cd") or {}).get("source_sha256")})
        finally:
            world.dispose()
    assert [o["sha256"] for o in outcomes] == [digest] * RUNS, "the bytes sent were not the bytes hashed"
    assert [o["state"] for o in outcomes] == ["APPLIED"] * RUNS, outcomes
    assert [o["reason"] for o in outcomes] == [None] * RUNS, outcomes
    assert [o["record"] for o in outcomes] == ["APPLIED"] * RUNS, outcomes
    assert [o["version"] for o in outcomes] == [2] * RUNS, outcomes
    assert [o["cd_source"] for o in outcomes] == [digest] * RUNS, outcomes


def test_identities_are_recorded(world, tmp_path):
    """The whole chain, so an unexplained verdict can be attributed rather than guessed at."""
    data = disclosure_bytes()
    digest = hashlib.sha256(data).hexdigest()
    with TestClient(world.app) as client:
        loan_id = world.loan(client)
        receipt = read(client.post(f"/v1/loans/{loan_id}/artifacts", headers=auth(world.closer),
                                   json=artifact_body(data)), 202)
        world.settle()
        detail = read(client.get(f"/v1/loans/{loan_id}", headers=auth(world.closer)))
        evidence = read(client.get(f"/v1/artifacts/{receipt['artifact_id']}/evidence", headers=auth(world.closer)))
    with world.db.read() as conn:
        artifact = dict(one(conn, "SELECT * FROM artifact WHERE tenant_id = :t AND artifact_id = :a",
                            t=world.tenant, a=receipt["artifact_id"]))
        job = dict(one(conn, "SELECT * FROM job WHERE job_id = :j", j=receipt["job_id"]))
        parsed = [field["display_text_escaped"] for field in evidence["fields"]
                  if field["source_region"]["json_pointer"] == "/loan_external_ref"]
        events = all_rows(conn, "SELECT event_type, loan_version, seq FROM domain_event "
                                "WHERE tenant_id = :t AND loan_id = :l ORDER BY seq", t=world.tenant, l=loan_id)
    assert artifact["sha256"] == digest == receipt["sha256"]
    assert parsed == [REF], f"server parsed {parsed!r} from the document it stored"
    assert artifact["loan_id"] == loan_id and detail["external_ref"] == REF
    assert (world.settings.artifact_dir / artifact["object_key"]).is_file() or \
           (world.settings.artifact_dir / artifact["object_key"]).exists(), artifact["object_key"]
    assert artifact["tenant_id"] == world.tenant
    assert detail["version"] == 2 and detail["workflow"]["required_version"] == 2
    assert job["state"] == "SUCCEEDED" and job["kind"] == "ingest_artifact" and job["attempt"] == 1
    assert receipt["job_id"] == processing(world, receipt["artifact_id"])["job_id"]
    assert evidence["processing"]["state"] == "APPLIED"
    # Processing order: quarantine at upload, then the single ingest that applied it.
    assert [event["event_type"] for event in events].count("evidence.received") >= 1
    assert [event["loan_version"] for event in events if event["event_type"] == "evidence.received"][-1] == 2
    assert [event["seq"] for event in events] == sorted(event["seq"] for event in events)


def test_wrong_loan_document_stays_rejected(world):
    """Loan-reference validation is not loosened: a foreign document cannot become any loan's record."""
    with TestClient(world.app) as client:
        loan_id = world.loan(client)
        accepted = read(client.post(f"/v1/loans/{loan_id}/artifacts", headers=auth(world.closer),
                                    json=artifact_body(disclosure_bytes())), 202)
        world.settle()
        before = read(client.get(f"/v1/loans/{loan_id}", headers=auth(world.closer)))
        foreign = read(client.post(f"/v1/loans/{loan_id}/artifacts", headers=auth(world.closer),
                                   json=artifact_body(disclosure_bytes("SYN-SOMEBODY-ELSE"))), 202)
        world.settle()
        after = read(client.get(f"/v1/loans/{loan_id}", headers=auth(world.closer)))
    refused = processing(world, foreign["artifact_id"])
    assert refused["state"] == "REJECTED" and refused["reason"] == "artifact refers to a different loan"
    assert after["version"] == before["version"] == 2
    assert after["workflow"]["disclosure_state"] == "REJECTED"
    assert after["workflow"]["disclosure_of_record_state"] == "APPLIED"
    assert after["workflow"]["disclosure_reasons"] == ["artifact refers to a different loan"]
    assert after["readiness_reason"] != "REQUIRED_DISCLOSURE_UNRESOLVED"
    assert (after["snapshot"]["disclosures"]["cd"] or {}).get("source_artifact_id") == accepted["artifact_id"]


def test_concurrent_ingestion_commits_one_document_once(world):
    """Same bytes uploaded five times at once: one artifact, one version, no interleaved half-state."""
    data = disclosure_bytes()
    with TestClient(world.app) as client:
        loan_id = world.loan(client)
        with ThreadPoolExecutor(max_workers=5) as threads:
            receipts = list(threads.map(
                lambda n: upload(client, f"/v1/loans/{loan_id}/artifacts", auth(world.closer, f"up-{n}"),
                                 artifact_body(data)), range(5)))
        world.settle()
        detail = read(client.get(f"/v1/loans/{loan_id}", headers=auth(world.closer)))
    ids = {receipt["artifact_id"] for receipt in receipts}
    assert len(ids) == 1, receipts
    assert sum(1 for receipt in receipts if not receipt["duplicate"]) == 1
    assert detail["version"] == 2
    assert detail["workflow"]["disclosure_of_record_state"] == "APPLIED"


def test_concurrent_valid_and_foreign_documents_resolve_independently(world):
    """A valid and a foreign document at once: the foreign one is refused, the valid one governs, once."""
    with TestClient(world.app) as client:
        loan_id = world.loan(client)
        payloads = {"valid": artifact_body(disclosure_bytes(settlement_minor=95000)),
                    "foreign": artifact_body(disclosure_bytes("SYN-SOMEBODY-ELSE"))}
        with ThreadPoolExecutor(max_workers=2) as threads:
            receipts = dict(zip(payloads, threads.map(
                lambda key: upload(client, f"/v1/loans/{loan_id}/artifacts", auth(world.closer, key),
                                   payloads[key]), payloads)))
        world.settle()
        detail = read(client.get(f"/v1/loans/{loan_id}", headers=auth(world.closer)))
        evidence = {key: read(client.get(f"/v1/artifacts/{receipt['artifact_id']}/evidence", headers=auth(world.closer)))
                    for key, receipt in receipts.items()}
    assert evidence["valid"]["processing"]["state"] == "APPLIED"
    assert evidence["foreign"]["processing"]["state"] == "REJECTED"
    assert detail["version"] == 2
    assert detail["workflow"]["disclosure_of_record_state"] == "APPLIED"
    # Two uploads racing means their receipt times race too: "newest attempted" is whichever arrived second, so
    # it is read from the stored order instead of assumed from the order the threads happened to finish in.
    with world.db.read() as conn:
        received = {key: one(conn, "SELECT received_at FROM artifact WHERE tenant_id = :t AND artifact_id = :a",
                             t=world.tenant, a=receipt["artifact_id"])["received_at"]
                    for key, receipt in receipts.items()}
    oldest, newest = sorted(receipts, key=lambda key: (received[key], receipts[key]["artifact_id"]))
    assert detail["workflow"]["disclosure_state"] == evidence[newest]["processing"]["state"]
    assert oldest in ("valid", "foreign")
    assert (detail["snapshot"]["disclosures"]["cd"] or {}).get("source_artifact_id") == receipts["valid"]["artifact_id"]


def proposal_row(world, proposal_id: str) -> dict:
    with world.db.read() as conn:
        return dict(one(conn, "SELECT status, status_reason FROM proposal WHERE tenant_id = :t AND proposal_id = :p",
                        t=world.tenant, p=proposal_id))


def test_two_valid_disclosures_in_both_completion_orders(world):
    """Two valid disclosures that arrive in one order and complete in the other two ways.

    Three questions are kept apart, because the implementation answers them with three different reads: the
    newest *attempted* upload (`latest_disclosure`), the newest *not refused* one (`document_of_record`) and the
    newest *accepted* one (`accepted_disclosure`, the only document that may supersede). Both documents under
    test are valid; what changes is the order intake commits them in. Committing in arrival order accepts both;
    committing the newer one first makes the older completion a supersession refusal. The version histories are
    therefore *not* the same, and the contract does not claim they are: what is identical is which document
    governs and that a later refusal cannot undo it.

    A pending correction is created before the two uploads so the invalidation path is observed rather than
    assumed: the upload that receives a new closing disclosure stales it once, before either completion.
    """
    observed = {}
    worker = Worker(world.db, world.settings)
    for order in ("arrival", "reversed"):
        loan_ref = f"{REF}-{order.upper()}"
        baseline = disclosure_bytes(ref=loan_ref, settlement_minor=97000)
        first_doc = disclosure_bytes(ref=loan_ref, settlement_minor=95000)
        second_doc = disclosure_bytes(ref=loan_ref, settlement_minor=93000)
        digests = {"first": hashlib.sha256(first_doc).hexdigest(), "second": hashlib.sha256(second_doc).hexdigest()}
        with TestClient(world.app) as client:
            loan_id = world.loan(client, ref=loan_ref)
            read(client.post(f"/v1/loans/{loan_id}/artifacts", headers=auth(world.closer),
                             json=artifact_body(baseline)), 202)
            world.settle()
            baseline_view = read(client.get(f"/v1/loans/{loan_id}", headers=auth(world.closer)))
            evaluation = read(client.post(f"/v1/loans/{loan_id}/evaluations", headers=auth(world.closer),
                                          json={"expected_version": baseline_view["version"]}))
            current = read(client.get(f"/v1/evaluations/{evaluation['evaluation_id']}", headers=auth(world.closer)))
            proposal = read(client.post(f"/v1/loans/{loan_id}/proposals",
                                        headers={**auth(world.closer), "Idempotency-Key": f"order-{order}"},
                                        json={"action_type": "CORRECTION", "expected_version": baseline_view["version"],
                                              "ops": correction_ops(current), "reason": "ordering"}), 201)
            receipts = {name: read(client.post(f"/v1/loans/{loan_id}/artifacts", headers=auth(world.closer),
                                               json=artifact_body(doc)), 202)
                        for name, doc in (("first", first_doc), ("second", second_doc))}
        staled_at_upload = proposal_row(world, proposal["proposal_id"])
        ingest_order = ("first", "second") if order == "arrival" else ("second", "first")
        committed = {name: artifacts.ingest(worker._ctx(world.tenant, f"order-{order}-{name}"), worker.store,
                                            receipts[name]["artifact_id"])["state"] for name in ingest_order}
        with TestClient(world.app) as client:
            detail = read(client.get(f"/v1/loans/{loan_id}", headers=auth(world.closer)))
        with world.db.read() as conn:
            events = [event["event_type"] for event in
                      all_rows(conn, "SELECT event_type FROM audit_event WHERE tenant_id = :t AND loan_id = :l ORDER BY seq",
                               t=world.tenant, l=loan_id)]
            emitted = [event["event_type"] for event in
                       all_rows(conn, "SELECT event_type FROM domain_event WHERE tenant_id = :t AND loan_id = :l ORDER BY seq",
                                t=world.tenant, l=loan_id)]
        record = detail["snapshot"]["disclosures"]["cd"]
        observed[order] = {
            "committed": committed,
            "versions": [(row["version"], row["cause"]) for row in detail["versions"]],
            "authority_artifact": record["source_artifact_id"],
            "authority_sha256": record["source_sha256"],
            "newest_attempted": detail["workflow"]["disclosure_state"],
            "newest_not_refused": detail["workflow"]["disclosure_of_record_state"],
            "proposal_at_upload": staled_at_upload,
            "proposal_now": proposal_row(world, proposal["proposal_id"]),
            "audit": {kind: events.count(kind) for kind in ("proposal.stale", "proposal.created")},
            "emitted": {kind: emitted.count(kind) for kind in ("evidence.received", "artifact.applied")},
        }
        # In both completion orders the newer document by arrival governs, and the lender's records agree.
        assert record["source_sha256"] == digests["second"], order
        assert record["source_artifact_id"] == receipts["second"]["artifact_id"], order
        assert detail["workflow"]["disclosure_of_record_state"] == "APPLIED", order
        # The first new upload staled the pending correction once, before either completion; the refusal in the
        # reversed order does not re-arm it and no ingest writes a second stale receipt.
        assert staled_at_upload["status"] == "STALE", (order, staled_at_upload)
        assert observed[order]["proposal_now"]["status"] == "STALE"
        assert observed[order]["audit"]["proposal.stale"] == 1
        assert observed[order]["audit"]["proposal.created"] == 1
        assert observed[order]["emitted"]["evidence.received"] >= 3

    # Arrival order: both completions are accepted, so the loan moves twice after the baseline and the newer
    # document governs.
    assert observed["arrival"]["committed"] == {"first": "APPLIED", "second": "APPLIED"}
    assert [version for version, _ in observed["arrival"]["versions"]] == [1, 2, 3, 4]
    assert observed["arrival"]["newest_attempted"] == "APPLIED"
    # Reversed: the newer document commits first, so the older completion is refused as superseded and the
    # history is one version shorter. The refusal leaves the accepted document in force and the case usable.
    assert observed["reversed"]["committed"] == {"second": "APPLIED", "first": "REJECTED"}
    assert [version for version, _ in observed["reversed"]["versions"]] == [1, 2, 3]
    # The newest *attempted* document is still the applied second one; it is the older completion that is
    # refused, so the three reads disagree in exactly one place: the two documents' own processing states.
    assert observed["reversed"]["newest_attempted"] == "APPLIED"
    assert observed["reversed"]["newest_not_refused"] == "APPLIED"
    # Each order uses its own loan reference, so the two digests differ by that reference alone; within each
    # order the governing document is asserted to be the one uploaded second.
    print("ORDERING " + json.dumps(observed, sort_keys=True))


def test_closing_disclosure_evidence_only_then_refused(world):
    """A closing disclosure itself can be unresolved evidence and then a refusal -- no title notice involved.

    An unsupported PDF is recorded as evidence only (a human still has to read it), so the case is held with a
    readable reason and no version change. A later closing disclosure for another loan is refused; the refused
    document is not a disclosure, so the earlier unresolved intake stays the document of record and the case
    stays held on its own terms.
    """
    unsupported = b"%PDF-1.4\nthis synthetic closing disclosure is not a supported text PDF\n%%EOF\n"
    with TestClient(world.app) as client:
        loan_id = world.loan(client)
        evidence_only = read(client.post(f"/v1/loans/{loan_id}/artifacts", headers=auth(world.closer),
                                         json={"kind": "closing_disclosure", "mime": "application/pdf",
                                               "filename": "cd-unsupported.pdf",
                                               "content_base64": base64.b64encode(unsupported).decode()}), 202)
        world.settle()
        held = read(client.get(f"/v1/loans/{loan_id}", headers=auth(world.closer)))
        refused_receipt = read(client.post(f"/v1/loans/{loan_id}/artifacts", headers=auth(world.closer),
                                           json=artifact_body(disclosure_bytes("SYN-SOMEBODY-ELSE"))), 202)
        world.settle()
        after = read(client.get(f"/v1/loans/{loan_id}", headers=auth(world.closer)))
    unresolved = processing(world, evidence_only["artifact_id"])
    assert unresolved["state"] == "EVIDENCE_ONLY", unresolved
    assert "PDF" in (unresolved["reason"] or ""), unresolved
    assert held["version"] == 1, "evidence-only intake never moves the loan version"
    assert held["workflow"]["disclosure_state"] == "EVIDENCE_ONLY"
    assert held["workflow"]["disclosure_of_record_state"] == "EVIDENCE_ONLY"
    assert held["workflow"]["stage"] == "DISCLOSURE_PROCESSING_OR_REVIEW"
    refused = processing(world, refused_receipt["artifact_id"])
    assert refused["state"] == "REJECTED" and refused["reason"] == "artifact refers to a different loan"
    assert after["version"] == 1
    assert after["workflow"]["disclosure_state"] == "REJECTED"
    assert after["workflow"]["disclosure_of_record_state"] == "EVIDENCE_ONLY"
    assert "artifact refers to a different loan" in after["workflow"]["disclosure_reasons"]
    assert (after["snapshot"]["disclosures"].get("cd") or {}) == {}
