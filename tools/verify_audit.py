#!/usr/bin/env python3
"""Independent audit-receipt verifier. Standard library only; shares no code with the service.

Usage: python3 tools/verify_audit.py evidence/audit-loan-demo-001.json [--checkpoint SEQ:HASH]

Recomputes event_hash = SHA-256("mortgage-cp/audit/v1" || 0x00 || canonical(envelope minus event_hash))
for every envelope, checks seq continuity and prev_hash linkage from genesis, and optionally checks a
trusted checkpoint obtained out of band. Exit 0 = valid, 1 = invalid.
"""

import hashlib
import json
import sys

GENESIS = "0" * 64
DOMAIN = b"mortgage-cp/audit/v1"


def canonical(value):
    def check(v):
        if isinstance(v, float):
            raise ValueError("float in canonical data")
        if isinstance(v, dict):
            for k, x in v.items():
                if not isinstance(k, str):
                    raise ValueError("non-string key")
                check(x)
        elif isinstance(v, list):
            for x in v:
                check(x)
    check(value)
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def verify(envelopes, checkpoint=None):
    prev, seq = GENESIS, 1
    for env in envelopes:
        if env.get("seq") != seq:
            return False, f"sequence gap at {seq}"
        if env.get("prev_hash") != prev:
            return False, f"prev_hash mismatch at seq {seq}"
        body = {k: v for k, v in env.items() if k != "event_hash"}
        digest = hashlib.sha256(DOMAIN + b"\x00" + canonical(body)).hexdigest()
        if digest != env.get("event_hash"):
            return False, f"event_hash mismatch at seq {seq}"
        prev, seq = env["event_hash"], seq + 1
    if checkpoint:
        cs, ch = checkpoint
        if not any(e["seq"] == cs and e["event_hash"] == ch for e in envelopes):
            return False, "trusted checkpoint not found in chain"
    return True, f"{seq - 1} events verified; head {prev}"


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    data = json.load(open(argv[1], encoding="utf-8"))
    envelopes = data["items"] if isinstance(data, dict) else data
    checkpoint = None
    if "--checkpoint" in argv:
        s, h = argv[argv.index("--checkpoint") + 1].split(":")
        checkpoint = (int(s), h)
    ok, msg = verify(envelopes, checkpoint)
    print(("VALID: " if ok else "INVALID: ") + msg)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
