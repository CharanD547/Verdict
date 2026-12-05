"""Seed and prove the complete synthetic closing loop against the local API.

Talks only to the loopback workspace (same-origin proxy at 127.0.0.1:8765), keeps
one cookie jar per principal, sends the documented Origin / X-Verdict-Request
headers, and records the real status of every call. No backend change, no direct
database access, no fabricated success.

    python tools/r7_seed.py            # seed + prove, writes var/r7-workspace/receipts

The script is idempotent in practice: loans are looked up by external_ref first,
and a duplicate invite that the API refuses is reported rather than retried blindly.
"""

from __future__ import annotations

import base64
import http.cookiejar
import json
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

BASE = "http://127.0.0.1:8765"
ORIGIN = BASE
ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "var" / "r7-workspace"
RECEIPTS = WORK / "receipts"
CD_TEMPLATE = ROOT / "fixtures" / "synthetic" / "scenario_a" / "closing_disclosure.json"
LOAN_TEMPLATE = ROOT / "fixtures" / "synthetic" / "scenario_a" / "loan.json"
PASSPHRASE = "synthetic-passphrase-01"
TENANT = "org-deff80df74227dce"

SUMMARY: dict = {"steps": [], "loans": [], "counters": {}}


class Client:
    def __init__(self, name: str):
        self.name = name
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def call(self, method: str, path: str, body: dict | None = None, *, key: str | None = None,
             origin: str = ORIGIN, extra: dict | None = None) -> tuple[int, dict, dict]:
        headers = {"Origin": origin, "X-Verdict-Request": "1", "Accept": "application/json"}
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if key:
            headers["Idempotency-Key"] = key
        if extra:
            headers.update(extra)
        request = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
        try:
            with self.opener.open(request, timeout=45) as response:
                raw = response.read().decode("utf-8", "replace")
                payload = json.loads(raw) if raw.strip().startswith(("{", "[")) else {"raw": raw}
                return response.status, payload, dict(response.headers)
        except urllib.error.HTTPError as error:
            raw = error.read().decode("utf-8", "replace")
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                payload = {"raw": raw[:400]}
            return error.code, payload, dict(error.headers)
        except urllib.error.URLError as error:
            return 0, {"code": "UNREACHABLE", "message": str(error)}, {}

    def get(self, path: str, **kw):
        return self.call("GET", path, **kw)

    def post(self, path: str, body=None, **kw):
        return self.call("POST", path, body, **kw)


def record(step: str, method: str, path: str, status: int, body: dict, *, note: str = "") -> dict:
    entry = {
        "step": step,
        "method": method,
        "path": path,
        "status": status,
        "ok": 200 <= status < 300,
        "note": note,
        "code": body.get("code") if isinstance(body, dict) else None,
        "message": body.get("message") if isinstance(body, dict) else None,
        "at": time.strftime("%H:%M:%S"),
    }
    if isinstance(body, dict):
        compact = {}
        for key, value in body.items():
            if isinstance(value, str):
                compact[key] = value if len(value) <= 90 else value[:90] + "…"
            elif isinstance(value, list):
                compact[key] = f"[{len(value)} items]"
            elif isinstance(value, dict):
                compact[key] = "{…}"
            else:
                compact[key] = value
        entry["response"] = compact
    RECEIPTS.mkdir(parents=True, exist_ok=True)
    safe = f"{len(SUMMARY['steps']):02d}-{step}".replace("/", "_")
    (RECEIPTS / f"{safe}.json").write_text(json.dumps(entry, indent=2) + "\n", encoding="utf-8")
    SUMMARY["steps"].append(entry)
    flag = "OK " if entry["ok"] else "ERR"
    print(f"{flag} {step:34s} {method:4s} {path:52s} {status} {entry['code'] or ''}", flush=True)
    return entry


def idem(tag: str) -> str:
    # Stable per run+tag so a retry inside one run cannot double-write.
    return f"r7-{tag}-{RUN_ID}"


RUN_ID = uuid.uuid4().hex[:10]


def invitation_accept(client: Client, code: str, step: str) -> dict | None:
    status, body, _ = client.post("/v1/invitations/accept",
                                  {"invitation_code": code, "passphrase": PASSPHRASE})
    record(step, "POST", "/v1/invitations/accept", status, body)
    return body if status == 200 else None


def sign_in(client: Client, subject: str, step: str) -> bool:
    status, body, _ = client.post("/v1/session/login",
                                  {"tenant_id": TENANT, "subject": subject, "passphrase": PASSPHRASE})
    record(step, "POST", "/v1/session/login", status, body)
    return status == 200


def invite_and_enroll(admin: Client, subject: str, display: str, role: str, tag: str) -> Client | None:
    client = Client(subject)
    status, body, _ = admin.post("/v1/organization/invitations",
                                 {"subject": subject, "display_name": display, "role": role})
    record(f"invite-{tag}", "POST", "/v1/organization/invitations", status, body)
    code = body.get("invitation_code") if isinstance(body, dict) else None
    if status in (200, 201) and code:
        if invitation_accept(client, code, f"accept-{tag}"):
            return client
        return None
    if status == 409:
        # Already enrolled from an earlier run of this script: this is the idempotent
        # path, so sign in instead and mark the invite step as already satisfied.
        SUMMARY["steps"][-1]["ok"] = True
        SUMMARY["steps"][-1]["note"] = "already enrolled; signed in instead"
        return client if sign_in(client, subject, f"login-{tag}") else None
    return None


def find_loan(closer: Client, external_ref: str) -> dict | None:
    status, body, _ = closer.get(f"/v1/loans?q={urllib.parse.quote(external_ref)}&limit=10")
    if status != 200:
        return None
    for loan in body.get("loans", body.get("items", [])):
        if loan.get("external_ref") == external_ref:
            return loan
    return None


def estimate_from_template(minor_delta: int) -> dict:
    template = json.loads(LOAN_TEMPLATE.read_text(encoding="utf-8"))
    estimate = json.loads(json.dumps(template["disclosures"]["le"]))
    for fee in estimate["fees"]:
        if fee["fee_key"] == "processing_fee":
            fee["amount_minor"] += minor_delta
    return estimate


def disclosure_for(external_ref: str, processing_delta: int, revision: int) -> dict:
    template = json.loads(CD_TEMPLATE.read_text(encoding="utf-8"))
    disclosure = json.loads(json.dumps(template))
    disclosure["loan_external_ref"] = external_ref
    disclosure["closing_disclosure"]["revision"] = revision
    for fee in disclosure["closing_disclosure"]["fees"]:
        if fee["fee_key"] == "processing_fee":
            fee["amount_minor"] += processing_delta
    return disclosure


LOANS = [
    {"ref": "SYN-R7-0142", "principal": 41_200_000, "rate": "6.875", "payment": 270_690,
     "date": "2026-12-18", "delta": 0, "cd": True},
    {"ref": "SYN-R7-0188", "principal": 26_850_000, "rate": "6.500", "payment": 169_742,
     "date": "2026-12-22", "delta": 0, "cd": True},
    {"ref": "SYN-R7-0203", "principal": 73_500_000, "rate": "7.125", "payment": 495_220,
     "date": "2027-01-08", "delta": 0, "cd": False},
]


def main() -> int:
    RECEIPTS.mkdir(parents=True, exist_ok=True)
    admin = Client("admin-account")
    if not sign_in(admin, "admin-account", "admin-login"):
        print("admin sign-in failed; cannot continue", flush=True)
        return 1

    closer = invite_and_enroll(admin, "closer-account", "Synthetic Closer", "closer", "closer")
    approver = invite_and_enroll(admin, "approver-account", "Synthetic Approver", "approver", "approver")
    if not closer or not approver:
        print("staff enrollment incomplete", flush=True)
        return 1

    status, body, _ = closer.get("/v1/me")
    record("closer-me", "GET", "/v1/me", status, body)

    created = []
    for spec in LOANS:
        existing = find_loan(closer, spec["ref"])
        if existing:
            loan = existing
            record(f"loan-exists-{spec['ref']}", "GET", "/v1/loans", 200, {"loan_id": loan.get("loan_id")})
        else:
            terms = {
                "principal_minor": spec["principal"], "note_rate_pct": spec["rate"],
                "payment_minor": spec["payment"], "term_months": 360,
                "closing_date": spec["date"],
            }
            payload = {"external_ref": spec["ref"], "terms": terms,
                       "loan_estimate": estimate_from_template(spec["delta"])}
            status, body, _ = closer.post("/v1/loans", payload, key=idem("loan-" + spec["ref"]))
            entry = record(f"loan-create-{spec['ref']}", "POST", "/v1/loans", status, body)
            if status not in (200, 201):
                continue
            loan = body.get("loan", body)
        loan_id = loan.get("loan_id") or loan.get("id")
        created.append({"ref": spec["ref"], "loan_id": loan_id, "cd": spec["cd"]})

        status, detail, _ = closer.get(f"/v1/loans/{loan_id}")
        record(f"loan-read-{spec['ref']}", "GET", f"/v1/loans/{loan_id}", status, detail)
        version = (detail.get("version") or detail.get("current_version")
                   or detail.get("loan", {}).get("version"))
        created[-1]["version"] = version
        created[-1]["readiness"] = detail.get("readiness") or detail.get("loan", {}).get("readiness")

        if spec["cd"]:
            disclosure = disclosure_for(spec["ref"], 0, 1)
            raw = json.dumps(disclosure).encode()
            upload = {"kind": "closing_disclosure", "mime": "application/json",
                      "filename": f"{spec['ref']}-cd.json",
                      "content_base64": base64.b64encode(raw).decode()}
            status, body, _ = closer.post(f"/v1/loans/{loan_id}/artifacts", upload)
            record(f"cd-upload-{spec['ref']}", "POST", f"/v1/loans/{loan_id}/artifacts", status, body)
            # Processing is asynchronous; poll the loan a few times for the applied version.
            for _ in range(12):
                time.sleep(1.5)
                status, detail, _ = closer.get(f"/v1/loans/{loan_id}")
                applied = detail.get("version") or detail.get("loan", {}).get("version")
                if applied and version and applied > version:
                    created[-1]["version"] = applied
                    break

        status, body, _ = closer.post(f"/v1/loans/{loan_id}/evaluations",
                                      {"expected_version": created[-1].get("version")},
                                      key=idem("eval-" + spec["ref"]))
        record(f"evaluation-{spec['ref']}", "POST", f"/v1/loans/{loan_id}/evaluations", status, body)
        if status in (200, 201):
            created[-1]["evaluation_id"] = body.get("evaluation_id") or body.get("id")
            created[-1]["findings"] = len(body.get("findings", [])) if isinstance(body.get("findings"), list) else None

        status, body, _ = closer.get(f"/v1/loans/{loan_id}/correction-preview")
        record(f"correction-preview-{spec['ref']}", "GET", f"/v1/loans/{loan_id}/correction-preview", status, body)
        if status == 200:
            (WORK / f"correction-preview-{spec['ref']}.json").write_text(
                json.dumps(body, indent=2) + "\n", encoding="utf-8")

    # --- counterparty task on the first loan ---------------------------------
    if created:
        loan = created[0]
        status, body, _ = closer.post(
            f"/v1/loans/{loan['loan_id']}/counterparty-invitations",
            {"display_name": "Synthetic Insurance Peer", "kind": "INSURANCE_BINDER"},
            key=idem("cp-invite"))
        record("counterparty-invite", "POST", f"/v1/loans/{loan['loan_id']}/counterparty-invitations", status, body)
        code = body.get("invitation_code") if isinstance(body, dict) else None
        subject = body.get("subject") or body.get("login_subject")
        task_id = body.get("task_id")
        if code and subject:
            peer = Client("counterparty")
            if invitation_accept(peer, code, "counterparty-accept"):
                status, task, _ = peer.get(f"/v1/tasks/{task_id}") if task_id else (0, {}, {})
                record("counterparty-task", "GET", f"/v1/tasks/{task_id}", status, task)
                # Permitted fields come from the task contract: binder_status is required;
                # anything else is a SCOPE_VIOLATION.
                fields = {"binder_status": "BOUND", "coverage_amount_minor": 41200000,
                          "annual_premium_minor": 184000, "effective_date": "2026-12-10",
                          "open_exception": None}
                status, body, _ = peer.post(f"/v1/tasks/{task_id}/submissions", {"fields": fields},
                                            key=idem("cp-submit"))
                record("counterparty-submit", "POST", f"/v1/tasks/{task_id}/submissions", status, body)

    # --- correction proposal + independent decision on the held loan --------
    held = next((l for l in created if l.get("cd")), None)
    if held:
        body = {}
        status = 0
        # The disclosure worker applies fees asynchronously and each application advances
        # the loan version; wait for it to settle so the preview is not stale on arrival.
        previous = None
        for _ in range(20):
            s, current, _ = closer.get(f"/v1/loans/{held['loan_id']}")
            version_now = current.get("version") if isinstance(current, dict) else None
            if version_now == previous:
                break
            previous = version_now
            time.sleep(1.2)
        for attempt in (1, 4):
            # Re-read the preview immediately before proposing: counterparty evidence can
            # advance the loan version, which makes an older preview stale by contract.
            pstatus, preview, _ = closer.get(f"/v1/loans/{held['loan_id']}/correction-preview")
            ops, action_type = [], "CORRECTION"
            expected = held.get("version")
            evaluation_id = held.get("evaluation_id")
            if pstatus == 200:
                ops = preview.get("suggested_ops") or []
                expected = preview.get("expected_version", expected)
                evaluation_id = preview.get("evaluation_id", evaluation_id)
            proposal_body = {"action_type": action_type, "expected_version": expected,
                             "evaluation_id": evaluation_id, "ops": ops,
                             "reason": "Reconcile the disclosed fees with the cured amounts."}
            status, body, _ = closer.post(f"/v1/loans/{held['loan_id']}/proposals", proposal_body,
                                          key=idem(f"proposal-{attempt}"))
            record(f"proposal-create-{attempt}", "POST", f"/v1/loans/{held['loan_id']}/proposals", status, body)
            if status != 409:
                break
            time.sleep(2.0)
        if status in (200, 201):
            proposal_id = body.get("proposal_id") or body.get("id")
            intent = body.get("intent_hash")
            expected = body.get("expected_version") or body.get("version") or held.get("version")
            (WORK / "proposal.json").write_text(json.dumps(body, indent=2) + "\n", encoding="utf-8")
            status, decision, _ = approver.post(
                f"/v1/proposals/{proposal_id}/decisions",
                {"decision": "APPROVE", "expected_version": expected, "intent_hash": intent,
                 "reason_code": "VERIFIED_CORRECTION"},
                key=idem("decision"))
            record("approver-decision", "POST", f"/v1/proposals/{proposal_id}/decisions", status, decision)
            held["proposal_id"] = proposal_id
            held["decision_status"] = status

            # A second governed step: readiness is proposed by the closer and decided
            # independently. Recorded as it actually answers, not assumed.
            status, after, _ = closer.get(f"/v1/loans/{held['loan_id']}")
            version_after = (after.get("version") or after.get("current_version")
                             or after.get("loan", {}).get("version"))
            # Readiness needs an evaluation of the committed version, not the previous one.
            status, ev, _ = closer.post(f"/v1/loans/{held['loan_id']}/evaluations",
                                        {"expected_version": version_after}, key=idem("eval-ready"))
            record("evaluation-after-correction", "POST", f"/v1/loans/{held['loan_id']}/evaluations", status, ev)
            status, ready, _ = closer.post(
                f"/v1/loans/{held['loan_id']}/proposals",
                {"action_type": "READY_FOR_EXTERNAL_REVIEW", "expected_version": version_after,
                 "ops": [], "reason": "Correction verified; requesting external review readiness."},
                key=idem("ready"))
            record("ready-proposal", "POST", f"/v1/loans/{held['loan_id']}/proposals", status, ready)
            if status in (200, 201):
                status, decision2, _ = approver.post(
                    f"/v1/proposals/{ready.get('proposal_id') or ready.get('id')}/decisions",
                    {"decision": "APPROVE", "expected_version": ready.get("expected_version") or version_after,
                     "intent_hash": ready.get("intent_hash"), "reason_code": "READY_CONFIRMED"},
                    key=idem("ready-decision"))
                record("ready-decision", "POST", "/v1/proposals/{id}/decisions", status, decision2)

    # --- audit + portfolio ---------------------------------------------------
    for loan in created:
        status, body, _ = closer.get(f"/v1/loans/{loan['loan_id']}/audit")
        record(f"audit-{loan['ref']}", "GET", f"/v1/loans/{loan['loan_id']}/audit", status, body)
        status, body, _ = closer.get(f"/v1/loans/{loan['loan_id']}/audit/verify")
        record(f"audit-verify-{loan['ref']}", "GET", f"/v1/loans/{loan['loan_id']}/audit/verify", status, body)

    for path in ("/v1/dashboard", "/v1/portfolio", "/v1/loans?limit=5"):
        status, body, _ = closer.get(path)
        record("portfolio-" + path.strip("/").replace("/", "-").replace("?", "-"), "GET", path, status, body)

    status, body, _ = admin.get("/v1/organization/members")
    record("members", "GET", "/v1/organization/members", status, body)

    SUMMARY["loans"] = [
        {k: v for k, v in loan.items() if k in ("ref", "loan_id", "version", "readiness", "evaluation_id")}
        for loan in created
    ]
    SUMMARY["counters"] = {
        "ok": sum(1 for s in SUMMARY["steps"] if s["ok"]),
        "failed": sum(1 for s in SUMMARY["steps"] if not s["ok"]),
    }
    (WORK / "seed-summary.json").write_text(json.dumps(SUMMARY, indent=2) + "\n", encoding="utf-8")
    print(f"\nseed complete: {SUMMARY['counters']['ok']} ok, {SUMMARY['counters']['failed']} failed")
    for step in SUMMARY["steps"]:
        if not step["ok"]:
            print(f"  FAILED {step['step']} {step['status']} {step['code']} {step.get('message')}")
    return 0


if __name__ == "__main__":
    import urllib.parse  # used by find_loan
    sys.exit(main())
