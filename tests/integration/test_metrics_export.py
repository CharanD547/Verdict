"""Prometheus scrape endpoint: off by default, token-gated, and reports queue state shared with the worker."""

from __future__ import annotations

import dataclasses

from fastapi.testclient import TestClient

from mortgage.api.app import create_app
from mortgage.metrics import Metrics
from tests.integration.test_scenarios import load_cd


def test_metrics_endpoint_is_off_without_token(env):
    assert env.client.get("/metrics").status_code == 404


def test_metrics_endpoint_requires_token_and_reports_queue_state(env):
    client = TestClient(create_app(dataclasses.replace(env.settings, metrics_token="scrape-secret"), env.db))
    assert client.get("/metrics").status_code == 401
    assert client.get("/metrics", headers={"Authorization": "Bearer wrong"}).status_code == 401
    load_cd(env)  # queues and runs jobs, emits outbox rows
    env.worker.beat()
    r = client.get("/metrics", headers={"Authorization": "Bearer scrape-secret"})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/plain")
    body = r.text
    assert "# TYPE verdict_jobs_succeeded gauge" in body and "verdict_workers_running 1" in body
    assert "verdict_worker_heartbeat_age_seconds" in body and "verdict_outbox_" in body


def test_prometheus_text_format():
    m = Metrics()
    m.inc("policy_denials", 2)
    for v in (1.0, 2.0, 3.0):
        m.observe("http_ms", v)
    text = m.prometheus({"jobs_queued": 4})
    assert "verdict_policy_denials_total 2" in text
    assert 'verdict_http_ms{quantile="0.5"} 2.0' in text and "verdict_http_ms_count 3" in text and "verdict_http_ms_sum 6.0" in text
    assert "# TYPE verdict_jobs_queued gauge\nverdict_jobs_queued 4" in text
