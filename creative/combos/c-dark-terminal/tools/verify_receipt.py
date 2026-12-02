#!/usr/bin/env python3
"""
verify_receipt.py — Standard-library-only hash-chain verifier and plain-text
exporter for Mortgage Closing Control Plane audit receipts.

Zero external dependencies (uses only argparse, hashlib, json, pathlib, sys).

Usage:
  python tools/verify_receipt.py data/receipt-loan-demo-001.json
  python tools/verify_receipt.py data/receipt-loan-demo-001.json --text-out data/receipt-loan-demo-001.txt
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

GENESIS_HASH = "GENESIS:MORTGAGE-CONTROL-PLANE:V1"
AUDIT_DOMAIN_PREFIX = "MORTGAGE_AUDIT_V1|"
INTENT_DOMAIN_PREFIX = "MORTGAGE_INTENT_V1|"


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def compute_event_hash(event: dict[str, Any]) -> str:
    body = {
        "actor": event["actor"],
        "event_type": event["event_type"],
        "loan_id": event["loan_id"],
        "payload": event["payload"],
        "prev_hash": event["prev_hash"],
        "seq": event["seq"],
        "state": event["state"],
        "timestamp": event["timestamp"],
    }
    raw = (AUDIT_DOMAIN_PREFIX + canonical_json(body)).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def compute_intent_hash(intent: dict[str, Any]) -> str:
    body = {
        "destination": intent["destination"],
        "evaluation_hash": intent["evaluation_hash"],
        "expected_version": intent["expected_version"],
        "expires_at": intent["expires_at"],
        "loan_id": intent["loan_id"],
        "ops": intent["ops"],
        "proposer": intent["proposer"],
        "required_role": intent["required_role"],
        "risk": intent["risk"],
        "rule_pack_digest": intent["rule_pack_digest"],
        "snapshot_hash": intent["snapshot_hash"],
    }
    raw = (INTENT_DOMAIN_PREFIX + canonical_json(body)).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def verify_receipt(receipt: dict[str, Any]) -> tuple[bool, list[str]]:
    errors: list[str] = []

    if receipt.get("synthetic_only") is not True:
        errors.append("Receipt missing synthetic_only=true invariant.")
    if receipt.get("release_allowed") is not False:
        errors.append("Receipt violates non-release invariant: release_allowed must be false.")

    events = receipt.get("events")
    if not isinstance(events, list) or len(events) == 0:
        errors.append("Receipt contains no events.")
        return False, errors

    declared_count = receipt.get("declared_event_count")
    if declared_count is not None and declared_count != len(events):
        errors.append(
            f"Truncation/count mismatch: declared_event_count={declared_count}, actual={len(events)}"
        )

    expected_prev = GENESIS_HASH
    for idx, ev in enumerate(events):
        expected_seq = idx + 1
        if ev.get("seq") != expected_seq:
            errors.append(f"Event index {idx}: expected seq={expected_seq}, got {ev.get('seq')}")
        if ev.get("prev_hash") != expected_prev:
            errors.append(
                f"Seq {expected_seq}: prev_hash mismatch (expected {expected_prev}, got {ev.get('prev_hash')})"
            )
        try:
            recomputed = compute_event_hash(ev)
        except KeyError as exc:
            errors.append(f"Seq {expected_seq}: missing required field {exc}")
            continue
        if ev.get("event_hash") != recomputed:
            errors.append(
                f"Seq {expected_seq}: TAMPER DETECTED — stored event_hash {ev.get('event_hash')} != recomputed {recomputed}"
            )
        expected_prev = ev.get("event_hash", "")

    declared_head = receipt.get("head_hash")
    actual_head = events[-1].get("event_hash")
    if declared_head != actual_head:
        errors.append(f"Head hash mismatch: declared {declared_head} != last event {actual_head}")

    intent = receipt.get("pinned_intent")
    if isinstance(intent, dict):
        try:
            recomputed_intent = compute_intent_hash(intent)
            if intent.get("intent_hash") != recomputed_intent:
                errors.append(
                    f"Intent hash TAMPER DETECTED — stored {intent.get('intent_hash')} != recomputed {recomputed_intent}"
                )
        except KeyError as exc:
            errors.append(f"Pinned intent missing required field {exc}")

    return len(errors) == 0, errors


def format_plain_text(receipt: dict[str, Any], ok: bool, errors: list[str]) -> str:
    lines: list[str] = []
    lines.append("================================================================================")
    lines.append("MORTGAGE CLOSING CONTROL PLANE — AUDIT RECEIPT (SYNTHETIC DEMO ONLY)")
    lines.append("================================================================================")
    lines.append(f"Receipt ID          : {receipt.get('receipt_id', 'unknown')}")
    lines.append(f"Loan ID / Specimen  : {receipt.get('loan_id', 'unknown')} ({receipt.get('specimen', '-')})")
    lines.append(f"Borrower (Synthetic): {receipt.get('borrower', 'unknown')}")
    lines.append(f"Release Allowed     : {str(receipt.get('release_allowed')).lower()}")
    lines.append(f"Max Reachable State : {receipt.get('highest_state', 'READY_FOR_EXTERNAL_REVIEW')}")
    lines.append(f"Declared Events     : {receipt.get('declared_event_count', len(receipt.get('events', [])))}")
    lines.append(f"Genesis Anchor      : {GENESIS_HASH}")
    lines.append(f"Chain Head Hash     : {receipt.get('head_hash', '-')}")
    if isinstance(receipt.get("pinned_intent"), dict):
        pi = receipt["pinned_intent"]
        lines.append(f"Pinned Intent Hash  : {pi.get('intent_hash', '-')}")
        lines.append(f"Proposer            : {pi.get('proposer', '-')}")
        lines.append(f"Required Approver   : {pi.get('required_role', '-')} (must differ from proposer)")
    lines.append(f"Verification Status : {'VALID (INTACT HASH CHAIN)' if ok else 'FAILED (TAMPER/TRUNCATION DETECTED)'}")
    lines.append("--------------------------------------------------------------------------------")
    lines.append("EVENT CHAIN:")
    for ev in receipt.get("events", []):
        lines.append(
            f"[{ev.get('seq'):02d}] {ev.get('timestamp')} | {ev.get('state'):<22} | {ev.get('event_type')}"
        )
        lines.append(f"     actor     : {ev.get('actor')}")
        lines.append(f"     prev_hash : {ev.get('prev_hash')}")
        lines.append(f"     event_hash: {ev.get('event_hash')}")
        lines.append(f"     payload   : {canonical_json(ev.get('payload', {}))}")
    if errors:
        lines.append("--------------------------------------------------------------------------------")
        lines.append("VERIFICATION ERRORS:")
        for err in errors:
            lines.append(f"  - {err}")
    lines.append("================================================================================")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Verify a Mortgage Closing Control Plane JSON audit receipt (stdlib-only)."
    )
    parser.add_argument("receipt_path", type=Path, help="Path to exported audit receipt JSON")
    parser.add_argument("--text-out", type=Path, default=None, help="Optional path to write plain-text receipt")
    parser.add_argument("--print-text", action="store_true", help="Print full plain-text receipt to stdout")
    args = parser.parse_args(argv)

    if not args.receipt_path.exists():
        print(f"ERROR: Receipt file not found: {args.receipt_path}", file=sys.stderr)
        return 2

    try:
        receipt = json.loads(args.receipt_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"ERROR: Invalid JSON in {args.receipt_path}: {exc}", file=sys.stderr)
        return 2

    ok, errors = verify_receipt(receipt)
    plain = format_plain_text(receipt, ok, errors)

    if args.text_out is not None:
        args.text_out.write_text(plain, encoding="utf-8")

    if args.print_text or not ok:
        print(plain)
    else:
        print(
            f"VERIFIED OK: {args.receipt_path} | events={len(receipt.get('events', []))} "
            f"| head={receipt.get('head_hash')}"
        )

    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
