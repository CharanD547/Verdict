#!/usr/bin/env python3
"""Verify an exported audit receipt (hash chain) -- standard library only, imports nothing from the app.

Usage:
    python verify_receipt.py RECEIPT.json                 # verify; exit 0 = valid, 1 = invalid, 2 = unreadable
    python verify_receipt.py RECEIPT.json --text          # also print the plain-text export
    python verify_receipt.py RECEIPT.json --export-text OUT.txt

Checks, per event: contiguous seq from 1, prev_hash equals the previous hash (genesis = 64 zeros),
hash == sha256("mortgage-audit-v1\\n" + prev_hash + "\\n" + canonical_json(event minus prev_hash/hash)),
and, for proposal.created events, intent_hash == sha256("mortgage-intent-v1\\n" + canonical_json(intent)).
Header checks: event_count and chain_head must agree with the events, release_allowed must be false.

Honest limit: this is tamper EVIDENCE, not WORM storage.  Someone who rewrites the whole file *and* its header
can produce a self-consistent chain; only an external checkpoint of chain_head would detect that.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys

GENESIS = "0" * 64
HASH_DOMAIN = "mortgage-audit-v1"
INTENT_DOMAIN = "mortgage-intent-v1"


def canon(value) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def verify(receipt: dict) -> list[str]:
    problems: list[str] = []
    if receipt.get("format") != "mortgage-audit-receipt/v1-synthetic":
        problems.append(f"unknown format {receipt.get('format')!r}")
    if receipt.get("release_allowed") is not False:
        problems.append("release_allowed must be false")
    events = receipt.get("events")
    if not isinstance(events, list) or not events:
        return problems + ["no events"]
    prev = GENESIS
    for index, event in enumerate(events, start=1):
        seq = event.get("seq")
        if seq != index:
            problems.append(f"event #{index}: seq is {seq!r}, expected {index} (gap, reorder or truncation)")
        if event.get("prev_hash") != prev:
            problems.append(f"event #{index}: prev_hash does not match the previous event hash")
        body = {k: v for k, v in event.items() if k not in ("prev_hash", "hash")}
        expected = sha(f"{HASH_DOMAIN}\n{event.get('prev_hash')}\n{canon(body)}")
        if event.get("hash") != expected:
            problems.append(f"event #{index} ({event.get('type')}): hash mismatch, content was altered")
        if event.get("type") == "proposal.created":
            data = event.get("data", {})
            want = sha(f"{INTENT_DOMAIN}\n{canon(data.get('intent'))}")
            if data.get("intent_hash") != want:
                problems.append(f"event #{index}: intent_hash does not match the intent it pins")
        prev = event.get("hash", "")
    if receipt.get("event_count") != len(events):
        problems.append(f"header event_count {receipt.get('event_count')} != {len(events)} events (truncation?)")
    if receipt.get("chain_head") != events[-1].get("hash"):
        problems.append("header chain_head does not match the last event hash")
    return problems


def to_text(receipt: dict) -> str:
    lines = [
        "MORTGAGE CLOSING CONTROL PLANE -- AUDIT RECEIPT (SYNTHETIC DATA, NOT A REAL LOAN)",
        f"loan_id       : {receipt.get('loan_id')}",
        f"format        : {receipt.get('format')}",
        f"release_allowed: false",
        f"event_count   : {receipt.get('event_count')}",
        f"chain_head    : {receipt.get('chain_head')}",
        f"hash_rule     : {receipt.get('hash_rule')}",
        "-" * 78,
    ]
    for e in receipt.get("events", []):
        lines += [
            f"#{e.get('seq'):<3} {e.get('ts')}  {e.get('type')}",
            f"     actor : {e.get('actor')} ({e.get('role')})",
            f"     note  : {e.get('summary')}",
            f"     data  : {canon(e.get('data'))}",
            f"     prev  : {e.get('prev_hash')}",
            f"     hash  : {e.get('hash')}",
        ]
    lines.append("-" * 78)
    lines.append("Tamper evidence, not WORM storage. Verify with tools/verify_receipt.py (stdlib only).")
    return "\n".join(lines) + "\n"


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("receipt")
    ap.add_argument("--text", action="store_true", help="print the plain-text export")
    ap.add_argument("--export-text", metavar="OUT", help="write the plain-text export to OUT")
    args = ap.parse_args(argv)
    try:
        with open(args.receipt, encoding="utf-8") as fh:
            receipt = json.load(fh)
    except (OSError, ValueError) as exc:
        print(f"UNREADABLE: {exc}")
        return 2
    problems = verify(receipt)
    if args.text:
        sys.stdout.write(to_text(receipt))
    if args.export_text:
        with open(args.export_text, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(to_text(receipt))
    if problems:
        print(f"INVALID  {receipt.get('loan_id')}  ({len(problems)} problem(s))")
        for p in problems:
            print("  -", p)
        return 1
    print(f"VALID    {receipt.get('loan_id')}  events={len(receipt['events'])}  head={receipt['chain_head'][:16]}...")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
