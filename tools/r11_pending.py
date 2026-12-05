"""Create two disposable R11 loans and leave one correction proposal pending on
each, using the closer's operator token. No decision is made here: the browser
approver makes it. Writes /tmp/r11-pending.json with the ids the UI needs.

    R11_CLOSER_TOKEN=op_... uv run --locked python tools/r11_pending.py
"""
from __future__ import annotations

import base64
import http.cookiejar
import json
import os
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "http://127.0.0.1:8768"
TENANT = "org-59dc5a55a3183ece"
SUBJECT = "closer-r11"
PASSPHRASE = os.environ.get("R11_CLOSER_PASS", "r11-closer-passphrase-01")
JAR = http.cookiejar.CookieJar()
OPENER = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(JAR))
TERMS = {
    "principal_minor": 41_200_000,
    "note_rate_pct": "6.875",
    "payment_minor": 270_690,
    "term_months": 360,
    "closing_date": "2026-12-18",
}
LE = json.loads((ROOT / "fixtures/synthetic/scenario_a/loan.json").read_text())["disclosures"]["le"]
CD = json.loads((ROOT / "frontend/lab/r10/candidates/c1/samples/closing_disclosure.json").read_text())


def call(method: str, path: str, body: dict | None = None, key: str | None = None):
    headers = {"Accept": "application/json", "Origin": BASE, "X-Verdict-Request": "1"}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if key:
        headers["Idempotency-Key"] = key
    request = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with OPENER.open(request, timeout=45) as response:
            raw = response.read().decode()
            return response.status, json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as error:
        raw = error.read().decode("utf-8", "replace")
        try:
            return error.code, json.loads(raw)
        except json.JSONDecodeError:
            return error.code, {"raw": raw[:500]}


def main() -> None:
    status, body = call("POST", "/v1/session/login", {
        "tenant_id": TENANT, "subject": SUBJECT, "passphrase": PASSPHRASE,
    })
    if status != 200:
        raise SystemExit(f"closer sign-in refused: {status} {body}")
    status, me = call("GET", "/v1/me")
    if status != 200:
        raise SystemExit(f"closer session not accepted: {status} {me}")
    print("closer:", me.get("role"), me.get("principal_id"))
    out = []
    for suffix in ("A", "B"):
        ref = f"SYN-R11-0615-{suffix}"
        status, page = call("GET", f"/v1/loans?q={ref}&limit=5")
        existing = next((row for row in page.get("items", page.get("loans", []))
                         if row.get("external_ref") == ref), None) if status == 200 else None
        if existing:
            loan_id = existing["loan_id"]
            print(ref, loan_id, "reusing")
        else:
            status, body = call("POST", "/v1/loans", {
                "external_ref": ref, "terms": TERMS, "loan_estimate": LE,
            }, key=f"r11-loan-{suffix}-{uuid.uuid4().hex[:6]}")
            if status not in (200, 201):
                raise SystemExit(f"loan {suffix} refused: {status} {body}")
            loan = body.get("loan", body)
            loan_id = loan.get("loan_id") or loan.get("id")
        status, detail = call("GET", f"/v1/loans/{loan_id}")
        version = detail.get("version") or detail.get("loan", {}).get("version")
        print(ref, loan_id, "v", version)

        cd = json.loads(json.dumps(CD))
        cd["loan_external_ref"] = ref
        cd["closing_disclosure"]["revision"] = 1
        raw = json.dumps(cd).encode()
        status, body = call("POST", f"/v1/loans/{loan_id}/artifacts", {
            "kind": "closing_disclosure", "mime": "application/json",
            "filename": f"{ref}.json", "content_base64": base64.b64encode(raw).decode(),
        }, key=f"r11-cd-{suffix}-{uuid.uuid4().hex[:6]}")
        if status not in (200, 201, 202):
            raise SystemExit(f"cd {suffix} refused: {status} {body}")
        for _ in range(30):
            time.sleep(1)
            status, detail = call("GET", f"/v1/loans/{loan_id}")
            if (detail.get("version") or 1) > version:
                version = detail.get("version")
                break
        print("  cd applied at v", version)
        status, ev = call("POST", f"/v1/loans/{loan_id}/evaluations", {"expected_version": version},
                          key=f"r11-eval-{suffix}-{uuid.uuid4().hex[:6]}")
        if status not in (200, 201):
            raise SystemExit(f"evaluation {suffix} refused: {status} {ev}")
        findings = [(f["rule_id"], f["status"], f["amount_minor"]) for f in ev.get("findings", [])]
        print("  evaluation", ev.get("evaluation_id"), ev.get("status"), findings)
        status, preview = call("GET", f"/v1/loans/{loan_id}/correction-preview")
        if status != 200:
            raise SystemExit(f"preview {suffix} refused: {status} {preview}")
        ops = preview.get("suggested_ops") or []
        status, proposal = call("POST", f"/v1/loans/{loan_id}/proposals", {
            "action_type": "CORRECTION",
            "expected_version": preview.get("expected_version", version),
            "evaluation_id": preview.get("evaluation_id", ev.get("evaluation_id")),
            "ops": ops,
            "reason": "Synthetic R11 acceptance: leave pending for the independent approver.",
        }, key=f"r11-proposal-{suffix}-{uuid.uuid4().hex[:6]}")
        if status not in (200, 201):
            raise SystemExit(f"proposal {suffix} refused: {status} {proposal}")
        print("  proposal", proposal.get("proposal_id"), proposal.get("status"),
              "v", proposal.get("expected_version"))
        out.append({
            "ref": ref, "loan_id": loan_id,
            "proposal_id": proposal.get("proposal_id") or proposal.get("id"),
            "intent_hash": proposal.get("intent_hash"),
            "expected_version": proposal.get("expected_version"),
            "evaluation_id": ev.get("evaluation_id"),
            "readiness": detail.get("readiness"),
        })
    Path("/tmp/r11-pending.json").write_text(json.dumps(out, indent=2) + "\n")
    print("wrote /tmp/r11-pending.json")


if __name__ == "__main__":
    main()
