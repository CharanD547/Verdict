"""Structured JSON logs with correlation IDs. Never log request bodies, documents, NPI or credentials."""

from __future__ import annotations

import json
import logging
import sys

log = logging.getLogger("mortgage")
SAFE_KEYS = {"correlation_id", "job_id", "kind", "worker_id", "method", "path", "status", "duration_ms", "principal_id", "code", "tenant_id",
             "config", "step", "signal"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        out = {"ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"), "level": record.levelname, "msg": record.getMessage()}
        for k in SAFE_KEYS:
            if hasattr(record, k):
                out[k] = getattr(record, k)
        if record.exc_info:
            out["exc_type"] = record.exc_info[0].__name__ if record.exc_info[0] else None
        return json.dumps(out)


def configure_logging(level: int = logging.INFO) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    log.handlers[:] = [handler]
    log.setLevel(level)
    log.propagate = False
