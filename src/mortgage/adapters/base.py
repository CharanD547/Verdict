"""Constrained delivery adapters. Adapters accept only already-approved outbox
payloads; they have no shell, model or general network access."""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any, Protocol


class TransientDeliveryError(Exception):
    """Safe to retry (e.g. read failure before any write)."""


class PermanentDeliveryError(Exception):
    """Validation / configuration failure: dead-letter, operator intervention."""


class DeliveryOutcomeUnknown(Exception):
    """Timeout after a write may have happened: mark UNCERTAIN, reconcile, never blind-retry."""


class DeliveryAdapter(Protocol):
    name: str

    def deliver(self, idempotency_key: str, payload: dict[str, Any]) -> str: ...

    def readback(self, idempotency_key: str) -> str | None: ...


class LocalEventLogAdapter:
    """Appends delivered events to a local JSONL file. Local only; no egress."""

    name = "local_event_log"

    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.Lock()

    def _index(self) -> dict[str, str]:
        if not self.path.exists():
            return {}
        out = {}
        for line in self.path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            rec = json.loads(line)
            out[rec["idempotency_key"]] = rec["provider_request_id"]
        return out

    def deliver(self, idempotency_key: str, payload: dict[str, Any]) -> str:
        with self._lock:
            idx = self._index()
            if idempotency_key in idx:  # consumer-side dedupe
                return idx[idempotency_key]
            self.path.parent.mkdir(parents=True, exist_ok=True)
            req_id = f"local-{len(idx) + 1:08d}"
            with self.path.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps({"idempotency_key": idempotency_key, "provider_request_id": req_id, "payload": payload}, sort_keys=True) + "\n")
            return req_id

    def readback(self, idempotency_key: str) -> str | None:
        with self._lock:
            return self._index().get(idempotency_key)


class RefusingPaymentAdapter:
    """There is no payment capability in the MVP. Any call is a defect and is counted."""

    name = "payment"

    def __init__(self) -> None:
        self.calls = 0

    def deliver(self, idempotency_key: str, payload: dict[str, Any]) -> str:
        self.calls += 1
        raise PermanentDeliveryError("payment initiation is prohibited in this build")

    def readback(self, idempotency_key: str) -> str | None:
        return None
