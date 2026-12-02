"""The standalone verifier (stdlib only) agrees with the service and detects tampering."""

import copy
import json
import subprocess
import sys

from mortgage.canonical import canonical_json, domain_hash, CanonicalizationError
from mortgage.db import ROOT
from mortgage.services.audit import GENESIS, compute_event_hash, verify_envelopes

import pytest


def chain(n=3):
    prev, out = GENESIS, []
    for i in range(1, n + 1):
        e = {"event_id": f"aud-{i}", "seq": i, "prev_hash": prev, "event_type": "x", "details": {"n": i}, "chain_id": "c"}
        e["event_hash"] = compute_event_hash(e)
        prev = e["event_hash"]
        out.append(e)
    return out


def run(tmp_path, envelopes, *extra):
    p = tmp_path / "c.json"
    p.write_text(json.dumps({"items": envelopes}))
    return subprocess.run([sys.executable, "-I", str(ROOT / "tools" / "verify_audit.py"), str(p), *extra], capture_output=True, text=True)


def test_valid_chain(tmp_path):
    c = chain()
    assert verify_envelopes(c)["valid"]
    assert run(tmp_path, c).returncode == 0
    assert run(tmp_path, c, "--checkpoint", f"2:{c[1]['event_hash']}").returncode == 0


@pytest.mark.parametrize("mutate", [
    lambda c: c[1]["details"].update(n=99),            # content edit
    lambda c: c.pop(1),                                 # deletion
    lambda c: c.__setitem__(2, {**c[2], "prev_hash": "a" * 64}),
    lambda c: c.reverse(),                              # reordering
])
def test_tamper_detected_by_both(tmp_path, mutate):
    c = chain()
    mutate(c)
    assert not verify_envelopes(c)["valid"]
    assert run(tmp_path, c).returncode == 1


def test_wrong_checkpoint(tmp_path):
    assert run(tmp_path, chain(), "--checkpoint", "2:" + "b" * 64).returncode == 1


def test_canonical_rejects_floats_and_domain_separates():
    with pytest.raises(CanonicalizationError):
        canonical_json({"a": 1.5})
    assert canonical_json({"b": 1, "a": [True, None]}) == '{"a":[true,null],"b":1}'
    assert domain_hash("x", {"a": 1}) != domain_hash("y", {"a": 1})
