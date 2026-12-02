"""Targeted regressions for M5 fencing, expired leases, shared rate limits, and quota serialization."""

from __future__ import annotations

import dataclasses
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from mortgage.api.app import create_app
from mortgage.automation.lease import Lease, LeaseLost, acquire
from mortgage.db import clock, one
from mortgage.errors import RateLimited
from mortgage.services import agents, quotas, sessions
from mortgage.services.loans import Ctx
from tests.conftest import AUDITOR
from tests.integration.test_offline_automation import offline_run


def test_expired_lease_release_is_refused(env):
    run = offline_run(env, "loan-demo-001")
    lease = acquire(env.db, "tenant-demo", run["run_id"], "loan-demo-001", owner="stale")
    assert lease is not None
    old = clock.offset
    try:
        clock.offset += timedelta(seconds=31)
        assert lease.release(None, event_cursor=None, resumed=False) is False
        with env.db.read() as conn:
            row = one(conn, "SELECT lease_owner, fence FROM automation_state WHERE tenant_id=:t AND run_id=:r",
                      t="tenant-demo", r=run["run_id"])
        assert row["lease_owner"] == "stale"
    finally:
        clock.offset = old


def test_invoke_rechecks_fence_in_second_transaction(env, monkeypatch):
    run = offline_run(env, "loan-demo-001")
    lease = acquire(env.db, "tenant-demo", run["run_id"], "loan-demo-001", owner="tester")
    assert lease is not None
    with env.db.read() as conn:
        p = sessions.run_principal(conn, "tenant-demo", run["run_id"])
        before = one(conn, "SELECT COUNT(*) AS n FROM agent_invocation WHERE tenant_id=:t AND run_id=:r",
                     t="tenant-demo", r=run["run_id"])["n"]
    ctx = Ctx(env.db, env.settings, p, "corr-test", fence=lease)
    calls: list[int] = []
    original = Lease.check

    def check(self, conn):
        calls.append(1)
        if len(calls) >= 2:
            raise LeaseLost()
        return original(self, conn)

    monkeypatch.setattr(Lease, "check", check)
    with pytest.raises(LeaseLost):
        agents.invoke(ctx, run["run_id"], {"tool": "list_loan_tasks", "agent": "offline-automation",
                                           "arguments": {"loan_id": "loan-demo-001"}}, None)
    assert len(calls) >= 2
    with env.db.read() as conn:
        after = one(conn, "SELECT COUNT(*) AS n FROM agent_invocation WHERE tenant_id=:t AND run_id=:r",
                    t="tenant-demo", r=run["run_id"])["n"]
    assert after == before


def test_shared_credential_rate_limit_is_database_backed(env):
    settings = dataclasses.replace(env.settings, rate_limit_per_minute=2)
    with TestClient(create_app(settings, env.db)) as a, TestClient(create_app(settings, env.db)) as b:
        codes = [a.get("/v1/loans", headers=AUDITOR).status_code,
                 b.get("/v1/loans", headers=AUDITOR).status_code,
                 a.get("/v1/loans", headers=AUDITOR).status_code]
    assert codes == [200, 200, 429]


def test_quota_check_rejects_over_limit(env):
    created = env.client.post("/v1/demo/sessions")
    assert created.status_code == 201, created.text
    tenant = created.json()["tenant_id"]
    with env.db.read() as conn:
        with pytest.raises(RateLimited):
            quotas.check(conn, dataclasses.replace(env.settings, max_tasks_per_tenant=0), tenant, "task")
