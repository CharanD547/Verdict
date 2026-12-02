#!/usr/bin/env python3
"""Verify sanitized receipt, exact artifact hashes, invariants; writes nothing."""
from __future__ import annotations
import hashlib
import json
import re
from pathlib import Path

H = Path(__file__).resolve().parent
ROOT = H.parent
P = H / "receipts" / "mortgage-integration-sprint-20261202s.json"
raw = P.read_text(encoding="utf-8")
d = json.loads(raw)
assert d["task_id"] == "mortgage-integration-sprint-20261202s"
assert d["fail"] == []
assert d["not_self_accepted"] is True
assert d["production"] is False
assert d["production_ready"] is False
assert d["safe"] is False
assert d["independent_acceptance"] is False
assert d["live_promotion"] is False
assert d["tunnel_reloaded"] is False
assert d["active_tunnel_or_operator_state_changed"] is False
assert d["existing_worktrees_modified"] is False
assert d["backend_modified"] is False
assert d["cinematic_modified"] is False
assert d["bridge_poc_modified"] is False
assert d["synthetic_data"]["review_status"] == "PENDING_REVIEW"
assert d["synthetic_data"]["release_allowed"] is False
assert d["synthetic_data"]["funding"] == "NEVER AVAILABLE"
assert d["synthetic_data"]["held_cure_minor"] == 61500
assert d["synthetic_data"]["separate_finance_charge_understatement_minor"] == 49500
assert d["synthetic_data"]["apr_display"] == "APR 7.1163% → 7.1288%"
assert d["bridge_validation"]["cursor_runner_sha256"] == "f5d4c7e04398c0da7c1fb8331c6a111c2e1c0f5374411ea91b61e151a934255e"
assert d["bridge_validation"]["cursor_runner_byte_identical"] is True
assert d["bridge_validation"]["no_guard_bypass"] is True
assert d["bridge_validation"]["no_tunnel_replacement_or_reload"] is True
assert "NOT LIVE" not in raw
assert "PENDING_HUMAN_REVIEW" not in raw
assert not re.search(r'"(?:release_allowed|funding_available)"\s*:\s*true', raw, re.I)
assert not re.search(r"C:\\Users\\|Bearer\s|sess_[A-Za-z0-9]|tunnel_[a-z0-9]{4}_|CONTROL_PLANE_API_KEY|BEGIN [A-Z ]*PRIVATE KEY|api_key\s*[:=]|password\s*[:=]", raw, re.I)
for artifact in d["artifacts"]:
    q = ROOT / artifact["path"]
    data = q.read_bytes()
    assert len(data) == artifact["bytes"], artifact["path"]
    assert hashlib.sha256(data).hexdigest() == artifact["sha256"], artifact["path"]
print(json.dumps({"status": "PASS", "json": True, "artifact_hashes": len(d["artifacts"]), "sanitized": True, "invariants": True, "writes": 0}, indent=2))
