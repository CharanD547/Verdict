from __future__ import annotations

import base64
import json
import os
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url

from mortgage.api.app import create_app
from mortgage.db import ROOT, Database, Settings, clock
from mortgage.seed import seed_run
from mortgage.worker.main import Worker

FIX = ROOT / "fixtures" / "synthetic"


def auth(pid: str) -> dict[str, str]:
    return {"Authorization": f"Bearer demo:{pid}"}


CLOSER, APPROVER, APPROVER2, AUDITOR = auth("closer-ana"), auth("approver-ben"), auth("approver-cy"), auth("auditor-dee")
TITLE, INSURER, LIMITED, OTHER, ADMIN = auth("title-tom"), auth("insurer-ivy"), auth("closer-limited"), auth("other-closer"), auth("demo-admin")


@dataclass
class Env:
    client: TestClient
    db: Database
    settings: Settings
    worker: Worker

    # ---- helpers -----------------------------------------------------------------
    def loan(self, loan_id: str, who=CLOSER) -> dict[str, Any]:
        r = self.client.get(f"/v1/loans/{loan_id}", headers=who)
        assert r.status_code == 200, r.text
        return r.json()

    def evaluate(self, loan_id: str, who=CLOSER) -> dict[str, Any]:
        v = self.loan(loan_id)["version"]
        r = self.client.post(f"/v1/loans/{loan_id}/evaluations", json={"expected_version": v}, headers=who)
        assert r.status_code == 200, r.text
        return r.json()

    def upload(self, loan_id: str, fixture: str, kind: str, mime: str = "application/json") -> dict[str, Any]:
        data = (FIX / fixture).read_bytes()
        r = self.client.post(f"/v1/loans/{loan_id}/artifacts", headers=CLOSER, json={
            "kind": kind, "mime": mime, "filename": Path(fixture).name, "content_base64": base64.b64encode(data).decode()})
        assert r.status_code == 202, r.text
        return r.json()

    def propose(self, loan_id: str, ops: list[dict[str, Any]], action: str = "CORRECTION", who=CLOSER, expect: int = 201, **extra):
        v = self.loan(loan_id)["version"]
        r = self.client.post(f"/v1/loans/{loan_id}/proposals", headers={**who, **extra.pop("headers", {})},
                             json={"action_type": action, "expected_version": v, "ops": ops, "reason": "test", **extra})
        assert r.status_code == expect, r.text
        return r.json()

    def decide(self, prop: dict[str, Any], decision: str = "APPROVE", key: str = "k1", who=APPROVER, expect: int = 200, **overrides):
        body = {"decision": decision, "expected_version": prop["expected_version"], "intent_hash": prop["intent_hash"],
                "reason_code": "VERIFIED_CORRECTION" if decision == "APPROVE" else "EVIDENCE_INSUFFICIENT", **overrides}
        r = self.client.post(f"/v1/proposals/{prop['proposal_id']}/decisions", json=body, headers={**who, "Idempotency-Key": key})
        assert r.status_code == expect, r.text
        return r.json()

    def cd_fee(self, loan_id: str, key: str) -> int:
        snap = self.loan(loan_id)["snapshot"]
        return next(f["amount_minor"] for f in snap["disclosures"]["cd"]["fees"] if f["fee_key"] == key)


@pytest.fixture
def database_url(tmp_path):
    target = os.environ.get("MORTGAGE_TEST_POSTGRES_URL")
    if not target:
        yield f"sqlite:///{tmp_path / 'test.db'}"
        return
    url = make_url(target)
    if (url.drivername, url.database) != ("postgresql+psycopg", "mortgage_test") or url.host not in ("127.0.0.1", "::1"):
        raise ValueError("PostgreSQL tests require a disposable loopback database named mortgage_test")
    schema = f"mortgage_test_{uuid4().hex}"
    admin = create_engine(url)
    try:
        with admin.begin() as conn:
            conn.exec_driver_sql(f"CREATE SCHEMA {schema}")
        yield url.update_query_dict({"options": f"-csearch_path={schema}"}).render_as_string(hide_password=False)
    finally:
        with admin.begin() as conn:
            conn.exec_driver_sql(f"DROP SCHEMA IF EXISTS {schema} CASCADE")
        admin.dispose()


@pytest.fixture
def env(tmp_path, database_url) -> Env:
    clock.offset = timedelta(0)
    settings = Settings(database_url=database_url, artifact_dir=tmp_path / "artifacts",
                        demo_mode=True, view_url_secret=b"test-secret", rate_limit_per_minute=10_000)
    db = Database(settings.database_url)
    app = create_app(settings, db)
    seed_run(db, settings, "default")
    client = TestClient(app, raise_server_exceptions=True)
    worker = Worker(db, settings, worker_id="test-worker")
    yield Env(client, db, settings, worker)
    clock.offset = timedelta(0)
    db.engine.dispose()


@pytest.fixture
def pack() -> dict[str, Any]:
    p = json.loads((ROOT / "fixtures" / "policy" / "demo-fixed-v1.json").read_text())
    return {**p, "body_hash": "test"}


def scenario_a_snapshot(with_cd: bool = True) -> dict[str, Any]:
    snap = json.loads((FIX / "scenario_a" / "loan.json").read_text())
    if with_cd:
        snap["disclosures"]["cd"] = json.loads((FIX / "scenario_a" / "closing_disclosure.json").read_text())["closing_disclosure"]
    return snap
