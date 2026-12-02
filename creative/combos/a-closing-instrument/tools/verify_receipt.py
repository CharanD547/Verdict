"""Stdlib-only hash-chain & monetary-invariant verifier for Combo A audit receipts.

Usage:
  python tools/verify_receipt.py data/audit-receipt-loan-demo-001.json
  python tools/verify_receipt.py data/audit-receipt-loan-demo-001.json --write-txt data/audit-receipt-loan-demo-001.txt
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

GENESIS_HASH = "0" * 64
EVENT_DOMAIN = "MORTGAGE-CONTROL-PLANE-AUDIT-V1\n"
RECEIPT_DOMAIN = "MORTGAGE-CONTROL-PLANE-RECEIPT-V1\n"


def canonical_json(obj: Any) -> str:
    """Deterministic compact JSON matching workspace/js/crypto_chain.js."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def format_cents(cents: int) -> str:
    """Integer-cents currency formatting without floating-point or toFixed; U+2212 for negatives."""
    if not isinstance(cents, int) or isinstance(cents, bool):
        raise ValueError(f"Expected integer cents, got {cents!r}")
    neg = cents < 0
    abs_cents = abs(cents)
    dollars, rem = divmod(abs_cents, 100)
    prefix = "\u2212$" if neg else "$"
    return f"{prefix}{dollars:,}.{rem:02d}"


def compute_event_hash(ev: dict[str, Any]) -> str:
    payload = {
        "seq": ev["seq"],
        "event_id": ev["event_id"],
        "timestamp_utc": ev["timestamp_utc"],
        "loan_id": ev["loan_id"],
        "snapshot_version": ev["snapshot_version"],
        "actor_id": ev["actor_id"],
        "actor_role": ev["actor_role"],
        "action_type": ev["action_type"],
        "before_state": ev["before_state"],
        "after_state": ev["after_state"],
        "proposal_id": ev.get("proposal_id"),
        "intent_hash": ev.get("intent_hash"),
        "amount_cents": ev.get("amount_cents"),
        "release_allowed": ev["release_allowed"],
        "note": ev["note"],
        "prev_hash": ev["prev_hash"],
    }
    raw = (EVENT_DOMAIN + canonical_json(payload)).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def compute_receipt_seal(receipt: dict[str, Any]) -> str:
    summary = {
        "loan_id": receipt["loan_id"],
        "specimen": receipt["specimen"],
        "snapshot_version": receipt["snapshot_version"],
        "highest_state": receipt["highest_state"],
        "release_allowed": receipt["release_allowed"],
        "box_a_breach_cents": receipt["box_a_breach_cents"],
        "bucket_10pct_excess_cents": receipt["bucket_10pct_excess_cents"],
        "total_cure_held_cents": receipt["total_cure_held_cents"],
        "finance_charge_understatement_cents": receipt["finance_charge_understatement_cents"],
        "apr_disclosed": receipt["apr_disclosed"],
        "apr_computed": receipt["apr_computed"],
        "head_hash": receipt["head_hash"],
        "event_count": len(receipt["events"]),
    }
    raw = (RECEIPT_DOMAIN + canonical_json(summary)).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def verify_receipt(receipt: dict[str, Any]) -> tuple[bool, list[str]]:
    errors: list[str] = []

    if receipt.get("release_allowed") is not False:
        errors.append(f"Invariant violation: release_allowed must be false, got {receipt.get('release_allowed')!r}")

    box_a = receipt.get("box_a_breach_cents")
    bucket = receipt.get("bucket_10pct_excess_cents")
    total = receipt.get("total_cure_held_cents")
    if isinstance(box_a, int) and isinstance(bucket, int) and isinstance(total, int):
        if box_a + bucket != total:
            errors.append(
                f"Arithmetic mismatch: {box_a} + {bucket} = {box_a + bucket}, expected total_cure_held_cents={total}"
            )
    else:
        errors.append("Missing integer cent fields for cure breakdown.")

    events = receipt.get("events")
    if not isinstance(events, list) or not events:
        errors.append("Receipt contains zero audit events.")
        return False, errors

    expected_prev = GENESIS_HASH
    for idx, ev in enumerate(events, start=1):
        if ev.get("seq") != idx:
            errors.append(f"Sequence gap/mismatch at index {idx}: seq={ev.get('seq')!r}")
        if ev.get("prev_hash") != expected_prev:
            errors.append(
                f"Chain break at seq {idx} ({ev.get('event_id')}): prev_hash={ev.get('prev_hash')!r}, expected={expected_prev!r}"
            )
        if ev.get("release_allowed") is not False:
            errors.append(f"Event seq {idx} violated release_allowed=false")
        try:
            computed_ev = compute_event_hash(ev)
        except KeyError as exc:
            errors.append(f"Event seq {idx} missing required field: {exc}")
            continue
        if ev.get("event_hash") != computed_ev:
            errors.append(
                f"Tampered event at seq {idx} ({ev.get('event_id')}): recorded={ev.get('event_hash')!r}, computed={computed_ev!r}"
            )
        expected_prev = ev.get("event_hash", "")

    if receipt.get("head_hash") != expected_prev:
        errors.append(
            f"Head hash mismatch: receipt head_hash={receipt.get('head_hash')!r}, final event_hash={expected_prev!r}"
        )

    try:
        expected_seal = compute_receipt_seal(receipt)
    except KeyError as exc:
        errors.append(f"Receipt missing seal field: {exc}")
        expected_seal = ""

    if receipt.get("receipt_sha256") != expected_seal:
        errors.append(
            f"Receipt seal mismatch: recorded={receipt.get('receipt_sha256')!r}, computed={expected_seal!r}"
        )

    return len(errors) == 0, errors


def render_plain_text(receipt: dict[str, Any]) -> str:
    ok, errs = verify_receipt(receipt)
    lines = [
        "========================================================================",
        "MORTGAGE CLOSING CONTROL PLANE - ARCHIVAL AUDIT RECEIPT (SYNTHETIC)",
        "========================================================================",
        f"Loan ID           : {receipt['loan_id']} ({receipt['specimen']})",
        f"Snapshot Version  : {receipt['snapshot_version']}",
        f"Highest State     : {receipt['highest_state']}",
        f"Release Allowed   : {str(receipt['release_allowed']).lower()} (non-funding control plane)",
        f"Generated UTC     : {receipt['generated_utc']}",
        "------------------------------------------------------------------------",
        "DETERMINISTIC COMPLIANCE FIGURES (INTEGER CENTS)",
        f"  Box A Zero-Tolerance Breach          : {format_cents(receipt['box_a_breach_cents'])}",
        f"  10% Fee Bucket Excess                : {format_cents(receipt['bucket_10pct_excess_cents'])}",
        f"  Total Lender Cure Held (A + 10%)     : {format_cents(receipt['total_cure_held_cents'])}",
        f"  Finance-Charge Understatement (SEP.) : {format_cents(receipt['finance_charge_understatement_cents'])}  [NEVER NETTED]",
        f"  APR Disclosed -> Computed            : {receipt['apr_disclosed']} -> {receipt['apr_computed']}",
        "------------------------------------------------------------------------",
        f"HASH-CHAINED AUDIT LOG ({len(receipt['events'])} EVENTS)",
    ]
    for ev in receipt["events"]:
        amt = format_cents(ev["amount_cents"]) if isinstance(ev.get("amount_cents"), int) else "-"
        lines.extend(
            [
                f"[{ev['seq']:02d}] {ev['timestamp_utc']}  {ev['event_id']}  {ev['action_type']}",
                f"     Actor  : {ev['actor_id']} ({ev['actor_role']})",
                f"     State  : {ev['before_state']} -> {ev['after_state']}  |  Amount: {amt}",
                f"     Intent : {ev.get('intent_hash') or '-'}",
                f"     Prev   : {ev['prev_hash']}",
                f"     Hash   : {ev['event_hash']}",
                f"     Note   : {ev['note']}",
                "",
            ]
        )
    lines.extend(
        [
            "------------------------------------------------------------------------",
            f"Chain Head SHA-256 : {receipt['head_hash']}",
            f"Receipt Seal SHA256: {receipt['receipt_sha256']}",
            f"Verification       : {'VERIFIED (INTACT)' if ok else 'FAILED: ' + '; '.join(errs)}",
            "========================================================================",
        ]
    )
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="Verify hash-chained Mortgage Closing audit receipt (stdlib only).")
    ap.add_argument("receipt_json", type=Path, help="Path to exported receipt JSON file")
    ap.add_argument("--write-txt", type=Path, default=None, help="Optional path to write plain-text export")
    args = ap.parse_args()

    try:
        receipt = json.loads(args.receipt_json.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"ERROR: Could not parse JSON ({args.receipt_json}): {exc}", file=sys.stderr)
        return 2

    ok, errors = verify_receipt(receipt)
    if args.write_txt is not None:
        args.write_txt.write_text(render_plain_text(receipt), encoding="utf-8")

    if ok:
        print(
            f"VERIFIED: {receipt['loan_id']} ({receipt['specimen']}) · {len(receipt['events'])} events · "
            f"head={receipt['head_hash'][:16]}... · seal={receipt['receipt_sha256'][:16]}..."
        )
        return 0

    print(f"FAILED VERIFICATION ({len(errors)} error(s)):", file=sys.stderr)
    for err in errors:
        print(f"  - {err}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
